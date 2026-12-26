export default defineEventHandler(async (event) => {
  await requireUserSession(event)

  const id = requireIdParam(event)

  const db = useDb()
  // A payment matched to this invoice goes back to review: left as it is, it
  // would stay "matched" to an invoice that no longer exists.
  db.transaction(() => {
    releaseMatches(db, id)
    db.prepare('DELETE FROM invoices WHERE id = ?').run(id)
  })()
  return { ok: true }
})
