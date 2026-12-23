import { businessDay } from '~~/server/utils/businessDay'
import { letterRecipient } from '~~/shared/utils/letter'

// The usual closing in the customer's language; it can be changed in the editor.
const CLOSING: Record<string, string> = {
  de: 'Freundliche Grüsse',
  fr: 'Meilleures salutations',
  it: 'Cordiali saluti',
  en: 'Kind regards'
}

// Starts a draft for a customer: the address and the language come from the
// customer, the rest is written in the editor.
export default defineEventHandler(async (event) => {
  await requireUserSession(event)

  const body = await readObjectBody(event)
  const customerId = Number(body?.customerId)
  if (!Number.isInteger(customerId)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid customer' })
  }
  const db = useDb()
  const customer = db
    .prepare(
      'SELECT name, contact_person, street, zip, city, country, language FROM customers WHERE id = ?'
    )
    .get(customerId) as Record<string, string | null> | undefined
  if (!customer) throw createError({ statusCode: 404, statusMessage: 'Customer not found' })

  const language = customer.language || 'de'
  const { lastInsertRowid } = db
    .prepare(
      `INSERT INTO letters (customer_id, recipient, language, letter_date, closing, created_by)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(
      customerId,
      letterRecipient(customer),
      language,
      businessDay(),
      CLOSING[language] ?? CLOSING.de,
      requestUser(event)?.id ?? null
    )
  return { id: lastInsertRowid }
})
