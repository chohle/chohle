---
name: verify-chohle
description: Start an isolated chohle instance (production build, its own temporary database with demo data, a free port) from the current checkout, to prove a change works in the real app through the browser or the API. Use when asked to verify, test, reproduce or screenshot chohle behaviour in the running app rather than only in unit tests.
---

# Verify chohle

chohle is one Nitro server that serves the web app and the API under `/api`,
plus the MCP endpoint at `/mcp`. This skill starts the production build with a
throwaway data folder. It never touches `data/` or a running dev server.

All commands run from the repo root.

## Launch

```bash
yarn build
node .claude/skills/verify-chohle/scripts/instance.mjs up
```

`up` prints one JSON line: `url`, `username`, `password`, `dir` (the data
folder, with `chohle.db` in it) and `pid`. The database holds the demo data of
`yarn seed`. Pass `--demo` to start in public demo mode instead (no login, a
sandbox per visitor). Rebuild after every code change: the instance runs
`.output`, not the sources.

## Drive it

- **API:** log in with `POST /api/auth/login` (`{"username","password"}`), keep
  the cookie, and send an `Origin` header equal to `url` on every write, or the
  cross-site guard answers 403.
- **Browser:** use Playwright against `url`; the login form is at `/login`.
- **Database:** read `dir/chohle.db` with `sqlite3` to confirm what was stored.
- **MCP:** create a token with `POST /api/mcp/tokens` (`{"name","scope"}`), then
  call `POST /mcp` with `Authorization: Bearer <token>`.
- **Mail:** nothing is sent. Without SMTP settings the instance has no mailer.

The rate limiter is active: more than 10 logins a minute get 429.

## Stop

```bash
node .claude/skills/verify-chohle/scripts/instance.mjs down <dir>
```

This stops the server and deletes the data folder. Always run it when done.

## Report

Say what was run and what was seen: status codes, database rows, screenshots.
Say plainly what was not checked.
