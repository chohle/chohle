// The picture of the signature that a letter can print under its closing.
// PNG only, as the logo: it is drawn into a PDF and keeps its transparency.
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const db = useDb()
  db.prepare('INSERT OR IGNORE INTO sender (id) VALUES (1)').run()
  const before = signaturePath(db)
  const stored = await saveImageUpload(event, ['image/png'])
  db.prepare('UPDATE sender SET signature_path = ? WHERE id = 1').run(stored)
  try {
    await deleteUpload(before)
  } catch {
    // The old file stays on disk; nothing points at it any more.
  }
  return { ok: true }
})
