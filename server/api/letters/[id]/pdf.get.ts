import { letterInputOf, letterPdf, requireLetter } from '~~/server/utils/letter'
import { contentDisposition } from '~~/server/utils/uploads'

// The stored PDF of a finished letter, or a draft rendered as it stands.
export default defineEventHandler(async (event) => {
  await requireUserSession(event)

  const id = requireIdParam(event)
  const db = useDb()
  const letter = requireLetter(db, id)
  const stored =
    letter.status === 'final'
      ? (db.prepare('SELECT pdf FROM letters WHERE id = ?').get(id) as { pdf: Buffer | null }).pdf
      : null
  const pdf = stored ?? (await letterPdf(db, letterInputOf(letter), letter.invoice_id))

  setHeader(event, 'Content-Type', 'application/pdf')
  setHeader(
    event,
    'Content-Disposition',
    contentDisposition(
      `${letter.letter_date} ${letter.subject || 'Brief'}.pdf`,
      getQuery(event).download ? 'attachment' : 'inline'
    )
  )
  return pdf
})
