---
name: api-endpoint
description: Add or change an API endpoint under server/api/ in chohle. Covers the file naming, the login check, reading and validating input, SQL, error codes, the demo block list, rate limiting and the test. Use whenever a route is created, renamed or given new input.
---

# API endpoint

## 1. Place the file

The path and method are the file name:

| Request                     | File                                    |
| --------------------------- | --------------------------------------- |
| `GET /api/articles`         | `server/api/articles/index.get.ts`      |
| `POST /api/articles`        | `server/api/articles/index.post.ts`     |
| `PUT /api/articles/7`       | `server/api/articles/[id].put.ts`       |
| `POST /api/invoices/7/send` | `server/api/invoices/[id]/send.post.ts` |

## 2. Write the handler

```ts
export default defineEventHandler(async (event) => {
  await requireUserSession(event)
  const id = requireIdParam(event)
  const input = parseArticle(await readObjectBody(event))

  const { changes } = useDb()
    .prepare('UPDATE articles SET name = ?, unit = ? WHERE id = ?')
    .run(input.name, input.unit, id)
  if (changes === 0) throw createError({ statusCode: 404, statusMessage: 'Not found' })
  return { ok: true }
})
```

- The session check comes first. Leave it out only for a route that is public
  on purpose, and say why in a comment.
- Parse the body into a typed object in one function. Trim strings, cap their
  length, check numbers are finite and in range, check enums against a list.
  Reject with 400; do not silently replace a bad value with a default.
- Amounts arrive as CHF and are stored as integer Rappen.
- Anything longer than a query and a check belongs in `server/utils/`, where it
  can be tested.

## 3. Check the two lists

- **Demo mode:** does the route reach an outside service (mail server, bank,
  LLM, OAuth) or the host's file system? Add it to `reachesExternalService` in
  `server/middleware/00.demo.ts`.
- **Rate limit:** is it expensive (sends mail, takes an upload, checks a
  password, calls a model)? Add its path to the matching list in
  `server/utils/rateLimit.ts`. Everything else gets the general read or write
  allowance automatically.

## 4. Test

- Put the logic in a util and test it in `test/` with an in-memory database:

  ```ts
  const db = new Database(':memory:')
  runMigrations(db)
  ```

- Then call the real route once with the `live-check` skill: the happy path,
  one bad input (expect 400) and one call without a login (expect 401).

## 5. Finish

- Never return a stored credential, a password hash or a file path on disk.
- If users see the feature, update its page in `docs/features/`.
