import { letterInputOf, letterPdf, requireDraft } from '~~/server/utils/letter'
import { recordReminderLetter } from '~~/server/utils/reminders'

// Finishes a draft: its PDF is rendered once and kept, so the letter stays as
// it went out even when the sender, the logo or the customer change later.
// A reminder counts as sent from here on.
export default defineEventHandler(async (event) => {
  await requireUserSession(event)

  const id = requireIdParam(event)
  const db = useDb()
  const letter = requireDraft(db, id)
  const level = letter.reminder_level
  // A reminder is dunning, which is the admin's.
  if (level) await requireAdmin(event)
  if (!letter.recipient || !letter.body) {
    throw createError({ statusCode: 400, statusMessage: 'A letter needs a recipient and a text' })
  }
  const l = letterInputOf(letter)
  const pdf = await letterPdf(db, l, letter.invoice_id)
  db.transaction(() => {
    if (level) recordReminderLetter(db, { ...letter, reminder_level: level })
    // Only if the draft is still exactly what was rendered: a save or a delete
    // from another tab in the meantime must not be locked in with this PDF.
    const { changes } = db
      .prepare(
        `UPDATE letters SET status = 'final', finalized_at = datetime('now'), pdf = ?
         WHERE id = ? AND status = 'draft' AND recipient = ? AND language = ? AND format = ?
           AND window_side = ? AND letter_date = ? AND subject = ? AND body = ? AND closing = ?`
      )
      .run(
        pdf,
        id,
        l.recipient,
        l.language,
        l.format,
        l.windowSide,
        l.date,
        l.subject,
        l.body,
        l.closing
      )
    if (changes !== 1) {
      throw createError({
        statusCode: 409,
        statusMessage: 'The letter changed in the meantime. Check it and finish it again.'
      })
    }
  })()
  return { ok: true }
})
