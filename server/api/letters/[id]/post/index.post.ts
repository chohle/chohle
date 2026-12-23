import { POSTAGES, epostConfig, submitToEpost, type Postage } from '~~/server/utils/epost'
import { requireLetter } from '~~/server/utils/letter'

// Hands a finished letter to ePost, which prints and posts it. ePost bills the
// letter, so only an admin may do this and a letter goes out once.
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
  // Claimed before the call, so a second click or a second tab cannot send
  // (and pay for) the same letter twice. A letter ePost refused can be sent again.
  const claimed = db
    .prepare(
      `UPDATE letters SET post_status = 'SENDING', post_postage = ?, post_error = NULL
       WHERE id = ? AND status = 'final' AND (post_status IS NULL OR post_status = 'ERROR')`
    )
    .run(postage, id)
  if (claimed.changes !== 1) {
    throw createError({ statusCode: 409, statusMessage: 'This letter was already sent by post' })
  }

  const { pdf } = db.prepare('SELECT pdf FROM letters WHERE id = ?').get(id) as { pdf: Buffer }
  const sender = db.prepare('SELECT name FROM sender WHERE id = 1').get() as
    { name: string | null } | undefined
  try {
    const deliveryId = await submitToEpost(config, {
      pdf,
      fileName: `letter-${id}.pdf`,
      title: letter.subject || `Letter ${id}`,
      senderName: sender?.name ?? '',
      reference: `letter-${id}`,
      recipient: letter.recipient,
      postage,
      format: letter.format,
      windowSide: letter.window_side
    })
    db.prepare(
      "UPDATE letters SET post_delivery_id = ?, post_status = 'CREATED', post_sent_at = datetime('now') WHERE id = ?"
    ).run(deliveryId, id)
    return { ok: true, status: 'CREATED' }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'ePost could not be reached'
    db.prepare("UPDATE letters SET post_status = 'ERROR', post_error = ? WHERE id = ?").run(
      message,
      id
    )
    throw createError({ statusCode: 502, statusMessage: message })
  }
})
