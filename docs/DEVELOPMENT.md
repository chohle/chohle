# Development

chohle runs entirely in Docker for development: the Nuxt app plus a Mailpit mail server.

## Prerequisites

- Docker and Docker Compose 2.24 or newer (`docker compose version`)

Node and Yarn run inside the container, so you do not need them on your host (though
having them helps your editor's type-checking).

## Getting started

```bash
docker compose up
```

No configuration is needed: the compose file loads `.env.development`, which
carries working development values.

- App: http://localhost:3000
- Mailpit web UI: http://localhost:8125 (SMTP on host port 1125)

There is no account yet. Create the admin once the app is up; it asks for a
password of at least 10 characters:

```bash
docker compose exec app yarn chohle admin:create owner
```

Without Docker: `yarn chohle admin:create owner`.

The app hot-reloads on file changes. Source is bind-mounted into the container, while
`node_modules` lives in a container-owned volume so native modules are built for Linux.

## Environment variables

| File               | What it is for                                                  |
| ------------------ | --------------------------------------------------------------- |
| `.env.development` | Development defaults, loaded by `docker compose up`. Committed. |
| `.env`             | Your own values. Not committed; wins over `.env.development`.   |
| `.env.sample`      | Every setting, explained. The template for a production `.env`. |
| `.env.demo`        | Template for a public demo instance.                            |
| `.env.test`        | Environment of the unit tests, loaded by `test/setup.ts`.       |

To change a setting locally (a real SMTP account, an LLM endpoint), put it in
`.env`. For `yarn dev` on the host without Docker, copy `.env.development` to
`.env` first, because Nuxt only reads `.env`.

| Variable                           | Purpose                                               |
| ---------------------------------- | ----------------------------------------------------- |
| `CHOHLE_TEAM`                      | `true` for company mode: users, roles, the Team tab   |
| `NUXT_APP_SECRET`                  | Secret that seals the session cookie (32+ characters) |
| `NUXT_SMTP_HOST`, `NUXT_SMTP_PORT` | SMTP target (Mailpit in development)                  |

## Adding a dependency

Because `node_modules` is a container-owned volume, install on the host and then sync
it into the running container:

```bash
yarn add <package>
docker compose exec app yarn install
```

## Database

chohle uses SQLite (better-sqlite3) at `data/chohle.db`. The whole `data/` folder
(database plus uploaded files) is your data: back it up and you have backed up
everything. It is gitignored.

### Migrations

Migrations are an append-only list in `server/utils/migrate.ts`, tracked in a
`schema_migrations` table, and applied automatically on server startup. To add one,
append an entry with the next ordered name and its SQL. Never edit a migration that has
already been applied; add a new one instead.

### Demo data

`yarn seed` fills the database with a realistic month at a glance: categories, six
months of expenses, salary and freelance income, customers, articles, and invoices.

It **deletes the existing business records first** and keeps only the owner login, so
use it on a development database only.

The app must have started once (so the schema exists) and must not be running while
the seed writes:

```bash
docker compose stop app
docker compose run --rm --no-deps app yarn seed
docker compose start app
```

Without Docker: stop `yarn dev`, run `yarn seed`, start it again.

## Project structure

```
app/              Nuxt app (pages, layouts, components, middleware)
server/api/       API endpoints (Nitro)
server/utils/     db connection, migrations, mailer
server/plugins/   startup plugins (migrate, account check)
docs/             documentation
data/             SQLite db and uploads (gitignored)
```

## Troubleshooting

If the dev server throws an odd module-resolution error (for example
`ENOTDIR ... server/utils/<file>.ts/package.json`) after many hot-reloads or after
moving or renaming route files, its module graph has gone stale. Restart the app:

```bash
docker compose restart app
```

If it persists, clear the Nuxt build cache and restart for a fully fresh build:

```bash
docker compose exec app rm -rf .nuxt
docker compose restart app
```

This only affects dev. The production build is a clean `yarn build`, not HMR.

### `command not found: nuxt` (app exits with code 127)

`node_modules` lives on a container-owned named volume (`chohle_node_modules`), and
Docker only seeds that volume from the image the **first time** the volume is created.
If the volume was created empty before deps finished installing, it stays empty and
`yarn dev` can't find the `nuxt` binary. A plain `docker compose up` reuses the empty
volume and keeps failing. Remove the volume and rebuild:

```bash
docker compose down -v        # -v drops the stale node_modules volume
docker compose up --build     # rebuilds the image and reseeds the volume
```

The `-v` is the important part: without it the empty volume survives and the error
persists.

## Production build

```bash
docker build --target prod -t chohle .
```

The production image runs the self-contained Nitro server with
`node .output/server/index.mjs`.

## Commit messages

This project follows Conventional Commits. See [the commit convention](COMMIT_CONVENTION.md).
