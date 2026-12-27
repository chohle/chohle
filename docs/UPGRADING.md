# Upgrading

What to do when moving an existing installation to a newer version. The
[changelog](CHANGELOG.md) lists everything that changed; this page only covers
what needs your attention.

The database is migrated on the first start of a new version, and an older
version cannot read it afterwards. From 0.1.0 on, chohle copies the database and
the uploads by itself before it migrates ([Backups](features/backups.md)).
That copy sits on the same disk as the data, so for the step away from 0.0.1,
which changes a lot, also back up the data volume yourself first.

## From 0.1.0

Nothing in `.env` or the deployment files has to change, with two exceptions:

- If you pinned a version, with `CHOHLE_TAG` in `.env` or in the `image:` line,
  set it to the new one. Otherwise the same version is pulled again.
- If you switched backups off with `CHOHLE_BACKUP_KEEP=0`, copy your data volume
  first, because no backup is made before the upgrade either.

Then pull the new image and start it. The database is backed up, then migrated:

```sh
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml up -d
```

What behaves differently:

- **Paid invoices** are the admin's. In company mode a member no longer marks an
  invoice paid or unpaid, and does not change or delete a paid one. Letter
  templates are changed by admins only.
- **Unassigned mail** is cleared away: what was filed or dismissed after 90 days,
  what nobody handled after a year. This starts with the first start of the new
  version. If old mail is still waiting there, file it before you upgrade.
- **Replies** are filed into a project by themselves only when the sender already
  belongs to its correspondence. Others wait in Unassigned mail with the project
  suggested.
- **MCP tokens and password links** work only while the admin who issued them is
  an active admin. With one admin, existing tokens are theirs. With several, a
  token from before keeps working for whoever holds it: create new ones and
  revoke the old. A password link sent before the upgrade works until it expires,
  at most seven days, whoever issued it. Sending that person a new link ends the
  old one.
- **Mailboxes** are no longer read once the admin who connected them is not an
  active admin any more. For one connected before the upgrade chohle does not know
  who that was and goes on reading it: remove it when that person leaves.
- **`CHOHLE_BANK_DIR`** is new and optional: the only folder a bank connection may
  read statements from. Set it when the admins in the app do not run the server.

## From 0.0.1

### 1. Check your `.env`

| Setting                                      | What to do                                                                                                                                                          |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NUXT_SESSION_PASSWORD`                      | Rename it to `NUXT_APP_SECRET`. The Docker image still accepts the old name; a start without Docker does not.                                                       |
| `NUXT_APP_SECRET`, `CHOHLE_SECRET`           | Must not be the `change-me…` placeholders, and `NUXT_APP_SECRET` needs 32+ characters. The app refuses to start otherwise. Generate one: `openssl rand -base64 32`. |
| `NUXT_ADMIN_USERNAME`, `NUXT_ADMIN_PASSWORD` | No longer read. Delete both lines. Your account and its password stay as they are in the database.                                                                  |
| `CHOHLE_TEAM`                                | New and optional. `true` if several people should work in the instance. See [Accounts, company mode and roles](features/team.md).                                   |
| `NUXT_RATE_LIMIT_TRUSTED_PROXY_HOPS`         | Only if you run your own reverse proxy instead of the bundled Caddy: set it to `1`. Otherwise all visitors count as one client and share one rate limit.            |
| `CHOHLE_TAG`                                 | New and optional. Pins the image version, for example `CHOHLE_TAG=0.1.0`.                                                                                           |

Changing `CHOHLE_SECRET` on an instance with connected mailboxes or a bank
connection needs the rotation steps in
[Mail sync](MAIL_SYNC.md#rotating-chohle_secret); do not just replace it.

The template was renamed from `.env.example` to `.env.sample`. Your own `.env`
is not affected.

### 2. Take the new deployment files

If you copied `docker-compose.prod.yml` and `Caddyfile` from the repository,
copy them again. The compose file reads `CHOHLE_TAG`, and Caddy now limits
upload size and sends an HTTPS-only header. Caddy only reads its file when it
starts, so restart it after step 3:

```sh
docker compose -f docker-compose.prod.yml restart caddy
```

### 3. Start the new version

```sh
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml up -d
docker compose -f docker-compose.prod.yml logs -f app
```

The first start migrates the database and converts stored mailbox and bank
credentials to the current format. After that, going back to 0.0.1 means
restoring your backup.

### 4. If the app refuses to start

The log says why. The two cases that come from 0.0.1:

- **A placeholder secret.** Fix `.env` as in step 1.
- **The admin still has the password `change-me`.** Give it a real one, then
  start again:

  ```sh
  docker compose -f docker-compose.prod.yml run --rm app chohle admin:create <username> --reset
  ```

### 5. Things that behave differently

- **The container no longer runs as root.** It hands existing data over to an
  unprivileged user (uid 1000) by itself. A folder you mounted yourself, such
  as a bank statement folder, must be readable and writable by uid 1000 (imported statements are moved to
  a `processed/` folder inside it); or set
  `CHOHLE_RUN_AS_ROOT=true` to keep the old behaviour.
- **Signing in:** everyone is signed out once by the upgrade. Repeated wrong
  passwords are slowed down, and requests are rate-limited per client address.
- **Accounts:** a further admin, or your way back in after a lost password, is
  the `chohle admin:create` command on the server
  ([details](features/team.md#the-admin-account)). Two-factor sign-in can be set
  up under **Profile**.
- **New and optional:** a company can invite users with roles
  ([Team](features/team.md)), sign in with Google or Microsoft
  ([details](features/sso.md)), and see who did what under **History**
  ([details](features/history.md)). **Profile** lists the devices an account
  is signed in on, and a sign-in from a new device sends an email
  ([details](features/sessions.md)). None of it needs a setting to keep
  working as before.
- **Amounts are exact to the Rappen.** MWST and totals are no longer rounded to
  5 Rappen. Invoices and quotes that were already sent keep their old amounts;
  drafts and everything new are calculated exactly. The same goes for the
  input VAT of expenses in the tax export: expenses booked before the upgrade
  keep their old figure, so a year you have already filed exports unchanged.
- **Customers** with issued invoices can no longer be deleted.
- **Bank matching** leaves payments in a foreign currency unmatched instead of
  marking a CHF invoice as paid.
- **Emails you receive** show remote images only after you choose to load them.
- **Demo mode** (`CHOHLE_DEMO=true`): sandboxes are limited per address and in
  size.
