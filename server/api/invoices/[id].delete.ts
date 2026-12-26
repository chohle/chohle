export default defineEventHandler(async (event) => {
  await requireUserSession(event)

  const id = requireIdParam(event)

  const db = useDb()
  const invoice = db.prepare('SELECT status FROM invoices WHERE id = ?').get(id) as
    { status: string } | undefined
  if (invoice?.status === 'paid' && salesOnly(event)) {
    throw createError({ statusCode: 403, statusMessage: 'Only an admin deletes a paid invoice' })
  }
  // A payment matched to this invoice goes back to review: left as it is, it
  // would stay "matched" to an invoice that no longer exists.
  db.transaction(() => {
    releaseMatches(db, id)
    db.prepare('DELETE FROM invoices WHERE id = ?').run(id)
  })()
  return { ok: true }
})
