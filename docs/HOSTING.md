# Hosting chohle online (optional)

chohle is **local-first**: the normal way to use it is on your own machine
(`docker compose up`, see the [README](../README.md)). You do **not** need to
host it anywhere to use it.

This guide is only for when you want chohle reachable over the internet, for
example to run the **public demo** (see [Demo mode](DEMO_MODE.md)) or to reach
your own instance remotely. It uses one small Linux VPS with Docker + Caddy
(automatic HTTPS).

> **Don't use serverless hosts** (Vercel / Netlify / Cloudflare Workers). chohle
> is one long-lived Node process with a file-based SQLite database and background
> jobs. It needs a normal server with a persistent disk, not functions.

## 1. Pick a host

Anything that runs Docker works. A 2 GB VPS is comfortable (e.g. Hetzner CX22
~€4/mo, DigitalOcean, Linode). 1 GB also runs it, but `yarn build` is
memory-hungry, add swap (below) or build the image elsewhere.

## 2. DNS

Point an **A record** for your domain (e.g. `app.example.com`) at the VPS IP
_before_ deploying, Caddy needs it to issue the TLS certificate. Open ports
**80** and **443**. (If you front it with Cloudflare's proxy, see "Behind a
proxy" at the bottom.)

## 3. Server setup

```sh
# Docker + compose plugin
curl -fsSL https://get.docker.com | sh

# 1 GB box only: 2 GB swap so the build doesn't OOM
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile \
  && sudo mkswap /swapfile && sudo swapon /swapfile && echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab

git clone https://github.com/chohle/chohle.git chohle && cd chohle
```

## 4. Configure

```sh
cp .env.sample .env
```

Set, at minimum:

| Variable                 | Notes                                                                                     |
| ------------------------ | ----------------------------------------------------------------------------------------- |
| `DOMAIN`                 | e.g. `app.example.com`: Caddy gets the cert for this                                      |
| `CHOHLE_SECRET`          | random 32+ chars (at-rest encryption key): `openssl rand -hex 32`                         |
| `CHOHLE_SECRET_PREVIOUS` | only while rotating `CHOHLE_SECRET`, see [Mail sync](MAIL_SYNC.md#rotating-chohle_secret) |
| `NUXT_APP_SECRET`        | random 32+ chars (seals the session cookie)                                               |
| `CHOHLE_TEAM`            | `true` if several people work in it (see [Company mode](features/team.md))                |
| `CHOHLE_DEMO`            | `true` only if this is a public demo (see [Demo mode](DEMO_MODE.md))                      |

The app will not start while `NUXT_APP_SECRET` or `CHOHLE_SECRET`
still hold the `change-me` placeholders from `.env.sample`: with a publicly known
session secret anyone could sign themselves in.

## 5. Launch

```sh
docker compose -f docker-compose.prod.yml up -d
```

First boot pulls the published image (`ghcr.io/chohle/chohle:latest`), Caddy
fetches a Let's Encrypt cert, and the app comes up at `https://<DOMAIN>`.

```sh
docker compose -f docker-compose.prod.yml logs -f          # follow logs
docker compose -f docker-compose.prod.yml ps               # container status
```

Then create your admin account. It asks for a password of at least 10
characters:

```sh
docker compose -f docker-compose.prod.yml exec app chohle admin:create <username>
```

Sign in and set up two-factor sign-in under **Profile**. More on accounts, company
mode and roles: [Accounts, company mode and roles](features/team.md).

> Want a specific version instead of `latest`? Pin it in `docker-compose.prod.yml`
> (e.g. `image: ghcr.io/chohle/chohle:0.0.1`). Releases and the changelog are on the
> [Releases page](https://github.com/chohle/chohle/releases). To build from source
> instead of pulling, swap the `image:` line for `build: { context: ., target: prod }`.
>
> To try changes that are not released yet, set `CHOHLE_TAG=main`: that tag is rebuilt
> from the main branch every night. It can break; do not run your real books on it.

## 6. Updating

```sh
docker compose -f docker-compose.prod.yml pull             # fetch the new image
docker compose -f docker-compose.prod.yml up -d            # recreate the app
```

Your data is untouched (it lives on the `appdata` volume). Pinning a version? Bump the
tag in `docker-compose.prod.yml` first, then run the two commands above. Database
migrations apply automatically on startup.

The `Caddyfile` is a file on your host, not part of the image, so pulling a new image
does not change it. When a release changes it (the upload size limit and the HSTS
header were added this way), copy the new `Caddyfile` over yours and run
`docker compose -f docker-compose.prod.yml restart caddy`. Check with
`curl -sI https://your-domain | grep -i strict-transport-security`.

Coming from a version that used `NUXT_SESSION_PASSWORD`? The session secret is now
called `NUXT_APP_SECRET`. The image still reads the old name when the new one is unset,
so nothing breaks, but rename it in `.env` when convenient. Everyone is signed out once
after this update.

## Notes

- **Data persistence.** The database, uploads, and (in demo mode) the per-session
  sandboxes live in the `appdata` named volume. `docker compose ... down` keeps
  it; `down -v` wipes it.
- **SQLite + volumes.** On a Linux host a normal Docker volume is safe for
  SQLite. (The compose deliberately keeps the db on a _named volume_, not a
  macOS bind mount, which corrupts SQLite. See `docker-compose.yml`.)
- **Backups.** chohle copies the database and the uploads every night and
  before an upgrade, into `backups/` inside the `appdata` volume; restoring is
  one command ([Backups](features/backups.md)). Those copies share a disk with
  the data, so also copy the `appdata` volume (or the `data/` folder for a
  local install) to another machine: that is a backup of everything.
- **Unprivileged user.** The server runs as the `node` user (uid 1000), not as
  root. On the first start after updating, the image hands the existing data
  over to that user by itself. If you mount a folder into the container (for
  example a bank statement folder), uid 1000 must be able to read and write it.
  `CHOHLE_RUN_AS_ROOT=true` in `.env` restores the old behaviour.
- **Rolling back.** From this version on, stored mailbox and bank credentials
  are encrypted in a new format, and existing ones are converted on the first
  start. An older image cannot read them: after going back to one, reconnect
  the mailboxes and the bank connection, or restore the `appdata` backup taken
  before the update.
- **Owner password.** A new instance refuses to start with an owner password
  shorter than 10 characters.

- **Rate limiting.** The app limits requests per client address (for example 10
  login attempts and 20 outgoing emails a minute) and answers `429` beyond that.
  Repeated wrong passwords additionally lock that address out for up to 15 minutes.
  The image trusts one proxy (the bundled Caddy) for the client address when
  `DOMAIN` is set, and none otherwise. Behind your own proxy instead of Caddy, set
  `NUXT_RATE_LIMIT_TRUSTED_PROXY_HOPS=1`; with a CDN in front of Caddy, see the
  next section. Leave it unset when the app's port is reachable directly.

## Behind a proxy (Cloudflare)

If you proxy the domain through Cloudflare (orange-cloud) to hide the origin IP,
Caddy can't use the default HTTP challenge. The simplest setup: change the
`Caddyfile` site block to use `tls internal` and set Cloudflare's SSL/TLS mode to
**Full**. Cloudflare then serves the public cert and talks to Caddy over its
self-signed one. (Grey-cloud / "DNS only" is the no-extra-config alternative, but
it exposes the server IP.)

With Cloudflare in front, the app would otherwise see every visitor under
Cloudflare's address and rate-limit them as one. Tell Caddy to trust Cloudflare for
the client address (`trusted_proxies` in the Caddyfile's
[global `servers` options](https://caddyserver.com/docs/caddyfile/options#trusted-proxies))
and set `NUXT_RATE_LIMIT_TRUSTED_PROXY_HOPS=2` in `.env`.
