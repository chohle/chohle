export default defineEventHandler(async (event) => {
  await requireUserSession(event)

  return useDb()
    .prepare('SELECT id, name, subject, body, closing FROM letter_templates ORDER BY name')
    .all()
})
