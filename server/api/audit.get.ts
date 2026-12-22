// The history: who did what, newest first. Admins only.
import { listAudit } from '~~/server/utils/audit'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const query = getQuery(event)
  const number = (v: unknown) => {
    const n = Number(v)
    return Number.isInteger(n) && n > 0 ? n : undefined
  }
  const db = useDb()
  return {
    entries: listAudit(db, {
      q: typeof query.q === 'string' ? query.q.slice(0, 100) : undefined,
      userId: number(query.user),
      refusedOnly: query.refused === '1',
      before: number(query.before),
      limit: 100
    }),
    users: db.prepare('SELECT id, name, username FROM users ORDER BY id').all() as Array<{
      id: number
      name: string
      username: string
    }>
  }
})
