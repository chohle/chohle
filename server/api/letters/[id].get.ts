import { creatorName } from '~~/server/utils/audit'
import { epostConfig } from '~~/server/utils/epost'
import { requireLetter, sameLetters, signaturePath } from '~~/server/utils/letter'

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
    signature: !!letter.signature,
    // Whether the business profile has a signature to print.
    signature_available: !!signaturePath(db),
    duplicates: sameLetters(db, letter),
    post_unclear: !!post_unclear,
    // A finished letter is deleted by an admin, and not once ePost has it.
    deletable:
      letter.status === 'draft'
        ? !letter.reminder_level || isAdmin
        : isAdmin && (!letter.post_status || letter.post_status === 'ERROR'),
    // Sending by post costs money: offered to an admin, and only when set up.
    post_available: isAdmin && !!epostConfig()
  }
})
