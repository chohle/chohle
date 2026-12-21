export default defineEventHandler(async (event) => {
  await requireUserSession(event)

  const id = requireIdParam(event)

  // quote_items + invoice_reminders are wiped by ON DELETE CASCADE.
  // converted_invoice_id is ON DELETE SET NULL the other way (invoice
  // delete nulls our pointer); deleting the quote here has no side
  // effect on the linked invoice.
  const db = useDb()
  // Uploaded documents of the quote: their rows cascade, the files do not.
  const files = db
    .prepare('SELECT file_path AS f FROM quote_documents WHERE quote_id = ?')
    .all(id) as { f: string }[]
  const info = db.prepare('DELETE FROM quotes WHERE id = ?').run(id)
  if (info.changes === 0) {
    throw createError({ statusCode: 404, statusMessage: 'Not found' })
  }
  await deleteUploads(files.map((r) => r.f))
  return { ok: true }
})
