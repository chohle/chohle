import { POST_UNCLEAR } from '~~/server/utils/letter'

// Frees a letter whose handover to ePost has no known outcome, so it can be
// sent again. For an admin who has checked in the ePost account that the
// letter did not arrive there: sending it again is billed again.
export default defineEventHandler(async (event) => {
  await requireAdmin(event)

  const id = requireIdParam(event)
  const { changes } = useDb()
    .prepare(
      `UPDATE letters SET post_status = NULL, post_error = NULL, post_sent_at = NULL, post_postage = NULL
       WHERE id = ? AND ${POST_UNCLEAR}`
    )
    .run(id)
  if (changes !== 1) {
    throw createError({ statusCode: 409, statusMessage: 'Nothing to release for this letter' })
  }
  return { ok: true }
})
