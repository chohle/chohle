export default defineEventHandler(async (event) => {
  // A member may save a template, not change or remove the shared ones.
  await requireAdmin(event)

  useDb().prepare('DELETE FROM letter_templates WHERE id = ?').run(requireIdParam(event))
  return { ok: true }
})
