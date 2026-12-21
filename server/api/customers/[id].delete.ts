export default defineEventHandler(async (event) => {
  await requireUserSession(event)

  const id = requireIdParam(event)
  const db = useDb()

  // Deleting a customer cascades to their invoices. Issued invoices are
  // accounting records that have to be kept, so only a customer with nothing
  // but drafts can go; the owner removes issued invoices deliberately first.
  const issued = db
    .prepare(
      "SELECT COUNT(*) AS n FROM invoices WHERE customer_id = ? AND status IN ('sent', 'paid')"
    )
    .get(id) as { n: number }
  if (issued.n > 0) {
    throw createError({
      statusCode: 409,
      statusMessage: 'customer has issued invoices',
      data: { code: 'customer_has_invoices', invoices: issued.n }
    })
  }

  // Files of the rows the cascade is about to remove.
  const files = [
    ...(db.prepare('SELECT logo_path AS f FROM customers WHERE id = ?').all(id) as { f: string }[]),
    ...(db
      .prepare(
        `SELECT d.file_path AS f FROM quote_documents d
         JOIN quotes q ON q.id = d.quote_id WHERE q.customer_id = ?`
      )
      .all(id) as { f: string }[])
  ]

  db.prepare('DELETE FROM customers WHERE id = ?').run(id)
  await deleteUploads(files.map((r) => r.f))
  return { ok: true }
})
