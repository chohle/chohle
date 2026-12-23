import { creatorName } from '~~/server/utils/audit'

// The letters, newest first; `?customer=` narrows them to one customer.
export default defineEventHandler(async (event) => {
  await requireUserSession(event)

  const db = useDb()
  const customer = Number(getQuery(event).customer)
  const where = Number.isInteger(customer) ? 'WHERE l.customer_id = ?' : ''
  const rows = db
    .prepare(
      `SELECT l.id, l.customer_id, c.name AS customer_name, l.recipient, l.subject, l.letter_date,
              l.status, l.finalized_at, l.created_by
       FROM letters l LEFT JOIN customers c ON c.id = l.customer_id
       ${where}
       ORDER BY l.letter_date DESC, l.id DESC`
    )
    .all(...(where ? [customer] : [])) as Array<Record<string, unknown>>

  return rows.map(({ created_by, ...row }) => ({
    ...row,
    created_by_name: creatorName(db, created_by)
  }))
})
