import { businessDay } from '~~/server/utils/businessDay'
import { letterClosing } from '~~/server/utils/letter'
import { prepareReminder, reminderLetterText } from '~~/server/utils/reminders'
import { letterRecipient } from '~~/shared/utils/letter'

// Starts the next reminder of an invoice as a letter instead of an email, for a
// customer without an address or one who should get paper. Only a draft: the
// reminder counts as sent when the letter is finished.
export default defineEventHandler(async (event) => {
  await requireAdmin(event)

  const id = requireIdParam(event)
  const db = useDb()
  const { level, template, context, customerId } = prepareReminder(db, id)

  // One that was started earlier is opened again, with what was written in it.
  const open = db
    .prepare(
      "SELECT id FROM letters WHERE invoice_id = ? AND reminder_level = ? AND status = 'draft'"
    )
    .get(id, level) as { id: number } | undefined
  if (open) return { id: open.id }

  const customer = db
    .prepare(
      'SELECT name, contact_person, street, zip, city, country, language FROM customers WHERE id = ?'
    )
    .get(customerId) as Record<string, string | null>
  const language = customer.language || 'de'
  const text = reminderLetterText(template, context, letterClosing(language))
  const { lastInsertRowid } = db
    .prepare(
      `INSERT INTO letters (customer_id, recipient, language, letter_date, subject, body, closing,
                            created_by, invoice_id, reminder_level)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      customerId,
      letterRecipient(customer),
      language,
      businessDay(),
      text.subject,
      text.body,
      text.closing,
      requestUser(event)?.id ?? null,
      id,
      level
    )
  return { id: Number(lastInsertRowid) }
})
