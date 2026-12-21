export default defineEventHandler(async (event) => {
  await requireUserSession(event)

  const id = requireIdParam(event)

  const db = useDb()
  const row = db.prepare('SELECT stored_name FROM attachments WHERE id = ?').get(id) as
    { stored_name: string } | undefined
  if (row) {
    await deleteUpload(row.stored_name)
    db.prepare('DELETE FROM attachments WHERE id = ?').run(id)
  }
  return { ok: true }
})
