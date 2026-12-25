import { creatorName } from '~~/server/utils/audit'
import { epostConfig } from '~~/server/utils/epost'
import { requireLetter } from '~~/server/utils/letter'

export default defineEventHandler(async (event) => {
  await requireUserSession(event)

  const db = useDb()
  const { created_by, post_unclear, ...letter } = requireLetter(db, requireIdParam(event))
  const customer = letter.customer_id
    ? (db
        .prepare('SELECT name, contact_person FROM customers WHERE id = ?')
        .get(letter.customer_id) as { name: string; contact_person: string | null } | undefined)
    : undefined
  const invoice = letter.invoice_id
    ? (db.prepare('SELECT number FROM invoices WHERE id = ?').get(letter.invoice_id) as
        { number: string } | undefined)
    : undefined
  const isAdmin = requestUser(event)?.role === 'admin'
  return {
    ...letter,
    invoice_number: invoice?.number ?? null,
    // A reminder is dunning: others may read it, only an admin works on it.
    admin_only: !!letter.reminder_level && !isAdmin,
    customer_name: customer?.name ?? null,
    customer_contact: customer?.contact_person ?? null,
    created_by_name: creatorName(db, created_by),
    post_unclear: !!post_unclear,
    // Sending by post costs money: offered to an admin, and only when set up.
    post_available: isAdmin && !!epostConfig()
  }
})
