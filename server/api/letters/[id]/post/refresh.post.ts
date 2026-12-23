import { epostConfig, epostStatus } from '~~/server/utils/epost'

// Asks ePost where the letter stands and keeps the answer.
export default defineEventHandler(async (event) => {
  await requireAdmin(event)

  const id = requireIdParam(event)
  const config = epostConfig()
  if (!config) {
    throw createError({ statusCode: 409, statusMessage: 'Sending by post is not set up' })
  }
  const db = useDb()
  const row = db.prepare('SELECT post_delivery_id FROM letters WHERE id = ?').get(id) as
    { post_delivery_id: string | null } | undefined
  if (!row) throw createError({ statusCode: 404, statusMessage: 'Not found' })
  if (!row.post_delivery_id) {
    throw createError({ statusCode: 409, statusMessage: 'This letter was not sent by post' })
  }
  let result
  try {
    result = await epostStatus(config, row.post_delivery_id)
  } catch (error) {
    throw createError({
      statusCode: 502,
      statusMessage: error instanceof Error ? error.message : 'ePost could not be reached'
    })
  }
  if (result.status) {
    // Only for the delivery that was asked about: a newer attempt keeps its own state.
    db.prepare(
      'UPDATE letters SET post_status = ?, post_error = ? WHERE id = ? AND post_delivery_id = ?'
    ).run(result.status, result.error || null, id, row.post_delivery_id)
  }
  return result
})
