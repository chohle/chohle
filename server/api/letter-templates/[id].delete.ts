export default defineEventHandler(async (event) => {
  await requireUserSession(event)

  useDb().prepare('DELETE FROM letter_templates WHERE id = ?').run(requireIdParam(event))
  return { ok: true }
})
