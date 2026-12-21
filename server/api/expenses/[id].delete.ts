export default defineEventHandler(async (event) => {
  await requireUserSession(event)

  const id = requireIdParam(event)

  const db = useDb()
  const files = db.prepare('SELECT stored_name FROM attachments WHERE expense_id = ?').all(id) as {
    stored_name: string
  }[]
  for (const f of files) await deleteUpload(f.stored_name)

  db.prepare('DELETE FROM expenses WHERE id = ?').run(id)
  return { ok: true }
})
