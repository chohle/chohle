chohle is a single-user, self-hosted finance tool for a Swiss freelancer or one-person company: invoices with QR-bill, quotes, expenses, income, bank reconciliation, mail sync, tax export. Nuxt 4 (Vue 3, Nitro), SQLite (better-sqlite3), Yarn 4 via Corepack, Docker.

- **`app/`** - pages, components, composables (Nuxt UI)
- **`server/api/`** - API endpoints, one file per route and method
- **`server/utils/`** - business logic, database, migrations
- **`server/middleware/`** - rate limit, demo mode, cross-site write guard, session guard (run in file-name order)
- **`shared/`** - code used by both sides, and the translations in `shared/i18n/locales/`
- **`test/`** - Vitest unit tests
- **`docs/`** - all documentation, one page per feature in `docs/features/`

## Commands

- `yarn format:check`, `yarn typecheck`, `yarn test`, `yarn build`, then `yarn smoke` (needs the build). CI runs exactly these.
- `yarn format` fixes formatting. Do not hand-format.
- To check a change in the running app, use the `verify-chohle` skill in `.claude/skills/`.

## General

- Keep it lean. No new dependency for something a few lines can do.
- Comments say why, not what. No em dashes in text or comments.
- Do not create new markdown files outside `docs/`.
- Every UI string goes into all four locale files (en, de, fr, it). German uses Swiss spelling (ss, not ß).
- Documentation links inside `docs/CODE_OF_CONDUCT.md`, `docs/SECURITY.md` and `docs/CONTRIBUTING.md` must be absolute URLs: GitHub also shows these files in repository tabs, where relative links break.

## Server

- Every API handler starts with `await requireUserSession(event)` unless it is meant to be public.
- Read JSON bodies with `readObjectBody(event)` and ids with `requireIdParam(event)`. Validate every field; never pass a body to SQL as it came.
- SQL uses prepared statements with placeholders only.
- Money is stored as integer Rappen. Totals come from `computeInvoiceTotals` in `shared/utils/invoice.ts`; do not recompute them by hand.
- Functions in `server/utils/` are auto-imported in handlers. A util that has a unit test must import what it uses explicitly, because Vitest has no Nuxt runtime.
- Migrations are an append-only list in `server/utils/migrate.ts`. Never edit one that has shipped; add the next number.
- Secrets at rest go through `server/utils/secrets.ts`. Never return a stored credential in an API response.
- Uploaded files go through `server/utils/uploads.ts`, which checks the content, not the file name.
- A new endpoint that reaches an outside service must be added to the block list in `server/middleware/00.demo.ts`, and an expensive one to the rules in `server/utils/rateLimit.ts`.
- The assistant and the MCP server share one tool registry (`server/utils/assistant/tools.ts`). There is no delete tool and no send tool, on purpose.

## Tests

- New logic in `server/utils/` or `shared/` gets a unit test in `test/`.
- Tests use an in-memory database with `runMigrations`. They do not touch the network.

## Git and releases

- Conventional Commits for commit messages and pull request titles (see `docs/COMMIT_CONVENTION.md`). Pull requests are squash-merged.
- Never commit to `main` directly. Never merge the release pull request or publish anything unless asked to.
- GitHub Actions are referenced by version tag (`@v5`), not by commit SHA.
- Renovate is security-only. Do not bump dependencies without a reason.
