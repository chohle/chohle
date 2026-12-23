import { letterPdf, parseLetter, requireLetter } from '~~/server/utils/letter'

// The PDF of what is in the editor right now. Nothing is saved. `letterId` names
// the letter being edited, whose invoice (for a reminder) goes behind it.
export default defineEventHandler(async (event) => {
  await requireUserSession(event)

  const body = await readObjectBody(event)
  const letter = parseLetter(body)
  const db = useDb()
  let invoiceId: number | null = null
  if (body.letterId != null) {
    if (!Number.isInteger(body.letterId)) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid letter' })
    }
    invoiceId = requireLetter(db, body.letterId as number).invoice_id
  }
  setHeader(event, 'Content-Type', 'application/pdf')
  return letterPdf(db, letter, invoiceId)
})
