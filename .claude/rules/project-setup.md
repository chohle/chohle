# Project setup

## Stack

- **App:** Nuxt 4 (Vue 3, Nitro server), Nuxt UI, `@nuxtjs/i18n`
- **Data:** SQLite through better-sqlite3, one file under `data/`
- **Documents and mail:** pdfkit (invoices, quotes, QR-bill), nodemailer, IMAP, Gmail and Outlook sync
- **Tooling:** Yarn 4 through Corepack, Vitest, Prettier, Node as pinned in `.nvmrc`
- **Shipping:** Docker image behind Caddy (`docker-compose.prod.yml`)

## Start

```bash
docker compose up        # app on :3000, Mailpit on :8125, no configuration needed
docker compose exec app yarn chohle admin:create owner   # your login, asked once
```

Demo data comes from `yarn seed`; `docs/DEVELOPMENT.md` has the steps for the
Docker setup. It deletes the customers, invoices, expenses and other business
records of the database it runs against before inserting the demo data, so use
it on a development database only.

Without Docker: copy `.env.development` to `.env`, then `yarn install` and `yarn dev`.

## Commands

```bash
yarn format              # fix formatting (Prettier)
yarn format:check
yarn locales:check       # the four languages: same keys, agreed words
yarn typecheck
yarn test                # Vitest unit tests
yarn build
yarn smoke               # boots the build and exercises PDFs and the main pages
yarn browser-check       # signs in as each role in a browser (once: yarn playwright install chromium)
```

## Where things live

```
app/pages/            one file per screen
app/components/       shared UI
server/api/           endpoints, one file per route and method (invoices/[id].put.ts)
server/routes/        endpoints outside /api (the MCP endpoint)
server/middleware/    rate limit, demo mode, cross-site guard, session guard, history, permissions; run in file-name order
server/plugins/       start-up work: migrations, account check, secret rotation, backups
server/utils/         business logic, database access, PDF, mail, bank
server/utils/assistant/   tool registry shared by the in-app assistant and the MCP server
shared/               code used by both sides; translations in shared/i18n/locales/
test/                 unit tests
scripts/              seed and smoke scripts
docs/                 all documentation; one page per feature in docs/features/
```

## Environment files

- `.env.sample`: every setting, explained. The template for production.
- `.env.development`: defaults for `docker compose up`. Committed, so no real secrets.
- `.env.demo`: template for a public demo instance.
- `.env.test`: environment of the unit tests.
- `.env`: your own values. Never committed.

## Modes

- **Normal:** one admin account, everything behind a login.
- **Company (`CHOHLE_TEAM=true`):** admins invite members; what a member may do
  is in `docs/features/team.md`.
- **Demo (`CHOHLE_DEMO=true`):** no login; every visitor gets a private sandbox
  database. Anything that reaches an outside service is blocked.
