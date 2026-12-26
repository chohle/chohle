export default defineEventHandler(async (event) => {
  await requireUserSession(event)

  const id = requireIdParam(event)

  const db = useDb()
  const b = await readObjectBody(event)
  // Read after the body has arrived, and nothing below waits again: the
  // invoice cannot become paid between this check and the update.
  const before = db.prepare('SELECT status FROM invoices WHERE id = ?').get(id) as
    { status: string } | undefined
  if (!before) throw createError({ statusCode: 404, statusMessage: 'Not found' })
  const number = String(b?.number ?? '').trim()
  const title = String(b?.title ?? '').trim()
  const status = ['draft', 'sent', 'paid'].includes(b?.status) ? b.status : 'draft'
  // Whether an invoice is paid is the money side, which is the admin's: a
  // member neither marks one paid nor changes or reopens a paid one.
  if ((status === 'paid' || before.status === 'paid') && salesOnly(event)) {
    throw createError({ statusCode: 403, statusMessage: 'Only an admin changes a paid invoice' })
  }
  const issueDate = /^\d{4}-\d{2}-\d{2}$/.test(b?.issueDate) ? b.issueDate : null
  const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(b?.dueDate) ? b.dueDate : null
  // Number is optional: invoices start blank and the owner fills it in.
  if (!issueDate || !dueDate) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid invoice' })
  }

  const items = Array.isArray(b?.items) ? b.items : []
  const insert = db.prepare(
    `INSERT INTO invoice_items
       (invoice_id, article_id, description, quantity, unit, unit_price_rappen,
        discount_percent, mwst_percent, position)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )

  // Stamp paid_at when entering 'paid' (keep the original date if already set); clear otherwise.
  const current = db.prepare('SELECT paid_at, legacy_round5 FROM invoices WHERE id = ?').get(id) as
    { paid_at: string | null; legacy_round5: number } | undefined
  const paidAt =
    status === 'paid' ? current?.paid_at || new Date().toISOString().slice(0, 10) : null

  // Freeze the total when paid so realized revenue is stable; null while unpaid.
  const vat = !!(
    db.prepare('SELECT vat_registered FROM sender WHERE id = 1').get() as
      { vat_registered: number } | undefined
  )?.vat_registered
  const { totalRappen } = computeInvoiceTotals(
    items.map((it: Record<string, unknown>) => ({
      quantity: Number(it?.quantity) || 0,
      unitPriceRappen: Math.round((Number(it?.unitPrice) || 0) * 100),
      discountPercent: Number(it?.discountPercent) || 0,
      mwstPercent: Number(it?.mwstPercent) || 0
    })),
    vat,
    !!current?.legacy_round5
  )
  const totalSnapshot = status === 'paid' ? totalRappen : null

  db.transaction(() => {
    db.prepare(
      'UPDATE invoices SET number = ?, title = ?, status = ?, issue_date = ?, due_date = ?, paid_at = ?, total_rappen = ? WHERE id = ?'
    ).run(number, title, status, issueDate, dueDate, paidAt, totalSnapshot, id)

    // Unmarked as paid: the bank transaction that had paid it is free again.
    if (status !== 'paid') releaseMatches(db, id)

    db.prepare('DELETE FROM invoice_items WHERE invoice_id = ?').run(id)
    items.forEach((it: Record<string, unknown>, index: number) => {
      insert.run(
        id,
        normalizeArticleId(it?.articleId),
        String(it?.description ?? ''),
        Number(it?.quantity) || 0,
        String(it?.unit ?? ''),
        Math.round((Number(it?.unitPrice) || 0) * 100),
        Number(it?.discountPercent) || 0,
        Number(it?.mwstPercent) || 0,
        index
      )
    })
  })()

  return { ok: true }
})
