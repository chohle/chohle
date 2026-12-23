import { letterInputOf, letterPdf, requireDraft } from '~~/server/utils/letter'

// Finishes a draft: its PDF is rendered once and kept, so the letter stays as
// it went out even when the sender, the logo or the customer change later.
export default defineEventHandler(async (event) => {
  await requireUserSession(event)

  const id = requireIdParam(event)
  const db = useDb()
  const letter = requireDraft(db, id)
  if (!letter.recipient || !letter.body) {
    throw createError({ statusCode: 400, statusMessage: 'A letter needs a recipient and a text' })
  }
  const pdf = await letterPdf(db, letterInputOf(letter))
  db.prepare(
    "UPDATE letters SET status = 'final', finalized_at = datetime('now'), pdf = ? WHERE id = ? AND status = 'draft'"
  ).run(pdf, id)
  return { ok: true }
})
