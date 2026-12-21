---
name: live-check
description: Check a change in the running app instead of only in unit tests. Starts a throwaway chohle instance from the current build (temporary database with demo data, free port, optional demo mode) and stops it again. Use when asked to try, test, reproduce or screenshot behaviour in the real app, through the browser, the API or the MCP endpoint.
---

# Live check

chohle is one Nitro server that serves the web app and the API under `/api`,
plus the MCP endpoint at `/mcp`. This skill starts the production build with a
throwaway data folder. It never touches `data/` or a running dev server.

All commands run from the repo root.

## Launch

```bash
yarn build
node .claude/skills/live-check/scripts/instance.mjs up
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
- **Mail:** nothing can be sent. The instance takes no settings from your
  shell, and its SMTP host is a name that never resolves, so a send fails with
  a 500. With `--demo` a send is accepted and dropped; the server log then
  shows the recipient and the subject, not the body.

The rate limiter is active: more than 10 logins a minute get 429.

## Stop

```bash
node .claude/skills/live-check/scripts/instance.mjs down <dir>
```

This stops the server and deletes the data folder. Always run it when done.

## Report

Say what was run and what was seen: status codes, database rows, screenshots.
Say plainly what was not checked.
