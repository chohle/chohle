export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const db = useDb()
  await deleteUpload(signaturePath(db))
  db.prepare('UPDATE sender SET signature_path = NULL WHERE id = 1').run()
  return { ok: true }
})
