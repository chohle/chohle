import { POSTAGES, epostConfig, epostPrice, type Postage } from '~~/server/utils/epost'
import { requireLetter } from '~~/server/utils/letter'

// Asks ePost what posting this letter would cost. Nothing is sent or billed.
export default defineEventHandler(async (event) => {
  await requireAdmin(event)

  const id = requireIdParam(event)
  const body = await readObjectBody(event)
  const postage = body?.postage as Postage
  if (!POSTAGES.includes(postage)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid postage' })
  }
  const config = epostConfig()
  if (!config) {
    throw createError({ statusCode: 409, statusMessage: 'Sending by post is not set up' })
  }
  const db = useDb()
  const letter = requireLetter(db, id)
  if (letter.status !== 'final') {
    throw createError({ statusCode: 409, statusMessage: 'Finish the letter first' })
  }
  const { pdf } = db.prepare('SELECT pdf FROM letters WHERE id = ?').get(id) as { pdf: Buffer }
  try {
    const price = await epostPrice(config, {
      pdf,
      fileName: `letter-${id}.pdf`,
      title: letter.subject || `Letter ${id}`,
      senderName: '',
      reference: `letter-${id}`,
      recipient: letter.recipient,
      postage,
      format: letter.format,
      windowSide: letter.window_side
    })
    return { price }
  } catch (error) {
    throw createError({
      statusCode: 502,
      statusMessage: error instanceof Error ? error.message : 'ePost could not be reached'
    })
  }
})
