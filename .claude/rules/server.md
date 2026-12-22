---
paths:
  - 'server/**'
  - 'shared/utils/**'
  - 'test/**'
---

# Server

## Handlers

- Start every handler with `await requireUserSession(event)` unless it is
  public on purpose.
- Read a JSON body with `readObjectBody(event)` and an id with
  `requireIdParam(event)`. Both answer 400 on bad input.
- Validate each field you use. Never hand a request body to SQL as it came.
- Fail with `createError({ statusCode, statusMessage })`. 400 bad input, 404 not
  found, 409 conflict with existing data.
- Functions in `server/utils/` are auto-imported in handlers. A util that has a
  unit test imports what it needs explicitly, because Vitest has no Nuxt runtime.

## Roles

- A member may only call what `shared/permissions.ts` lists; everything else is
  admin-only by default, enforced in `server/middleware/03.permissions.ts`.
- A new endpoint that members need must be added to that list on purpose. An
  endpoint that manages the workspace also calls `requireAdmin(event)`.
- Who is asking comes from `requestUser(event)`, which the session guard fills
  from the database. Do not trust the role in the session cookie. An endpoint
  that acts on the caller's own account starts with `requireUser(event)`.
- Every way of signing in ends in `signIn(event, user)` (`server/utils/signIn.ts`),
  which opens the session row the guard checks. Never call `setUserSession` with
  a user yourself.
- Accounts are never created from the environment. The first admin comes from
  `scripts/chohle.mjs` (`chohle admin:create`); company mode is `CHOHLE_TEAM`,
  read through `teamEnabled()`.
- Sign-in with Google or Microsoft lives in `server/utils/sso.ts`. It finds an
  account by an address the provider confirmed and never makes an admin; a new
  member only for a domain in `CHOHLE_SSO_DOMAINS`. Keep every check of the id
  token there.
- Project stages and directions come from `shared/utils/projectStages.ts`. Do
  not list them again in a handler or a component.

## Database

- Prepared statements with `?` placeholders only. No string-built SQL from input.
- Schema changes are migrations appended to `server/utils/migrate.ts`. A
  migration that has shipped is never edited.
- Changes that belong together run in one `db.transaction`.
- better-sqlite3 is synchronous: no `await` inside a transaction.

## Money

- Amounts are integer Rappen in the database and in calculations. CHF with
  decimals exists only at the edges (input and display).
- Totals and VAT come from `computeInvoiceTotals` in `shared/utils/invoice.ts`,
  to the Rappen. Do not recompute them by hand, and pass the document's
  `legacy_round5` flag: documents sent before 0.0.2 keep their 5-Rappen rounding.
- A paid invoice keeps the total it was paid with (`total_rappen`). Do not
  recalculate it later.

## Secrets and files

- Stored credentials go through `server/utils/secrets.ts` and never appear in
  an API response.
- Uploads go through `server/utils/uploads.ts`. Images and receipts are
  identified by their content, not by the file name or the declared type.
- Quote documents are the exception: the declared type is checked against a
  list (PDF, Word, OpenDocument, RTF), and only a file declared as PDF is
  verified to be one. They are served back inline with that type, so never add
  a type to the list that a browser would run or render as a page.
- Hosts a user can type in (IMAP) are checked with `server/utils/hostGuard.ts`.
- Inbound email HTML is untrusted. It is shown only through
  `app/utils/sanitizeHtml.ts`.

## A new endpoint also needs

- nothing for the history: `server/middleware/03.audit.ts` records every
  changing request. Only what happens outside a request under `/api` writes its
  own entry with `tryRecordAudit`. Never put a secret in a route address; the
  history keeps addresses.

- a line in the demo block list (`server/middleware/00.demo.ts`) if it reaches
  an outside service or the host's files;
- a rule in `server/utils/rateLimit.ts` if it is expensive (mail, upload, model
  call, password check).

## Assistant and MCP

- Both use the tool registry in `server/utils/assistant/tools.ts`, and writes go
  through `commitWithAudit`.
- There is no tool that deletes and none that sends email. Keep it that way.
