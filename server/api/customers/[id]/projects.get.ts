// Projects (sales + procurement) linked to this customer, with rolled up
// invoice totals so the customer detail page can show budget context at a
// glance: how much each project is budgeted for and how much has actually
// been invoiced and paid against it.
import { mayReadProjectMail } from '~~/shared/permissions'

interface ProjectRow {
  id: number
  name: string
  direction: 'sales' | 'procurement'
  stage: string
  label: string
  budget_rappen: number
  budget_type: string
  due_date: string | null
  updated_at: string
  email_count: number
  invoice_count: number
  invoiced_rappen: number
  paid_rappen: number
}

interface ItemRow {
  invoice_id: number
  status: 'draft' | 'sent' | 'paid'
  quantity: number
  unit_price_rappen: number
  discount_percent: number
  mwst_percent: number
  project_id: number
}

export default defineEventHandler(async (event) => {
  await requireUserSession(event)

  const id = requireIdParam(event)

  const db = useDb()
  const projects = db
    .prepare(
      `SELECT p.id, p.name, p.direction, p.stage, p.label, p.budget_rappen, p.budget_type,
              p.due_date, p.updated_at,
              CASE WHEN ? = 1
                THEN (SELECT COUNT(*) FROM project_emails pe WHERE pe.project_id = p.id)
                ELSE 0 END AS email_count
       FROM projects p
       WHERE p.customer_id = ? AND (? = 0 OR p.direction = 'sales')
       ORDER BY p.updated_at DESC, p.id DESC`
    )
    // The mail of a project is not for every role, and neither is how much of it there is.
    .all(
      mayReadProjectMail(requestUser(event)?.role) ? 1 : 0,
      id,
      salesOnly(event) ? 1 : 0
    ) as Array<Omit<ProjectRow, 'invoice_count' | 'invoiced_rappen' | 'paid_rappen'>>

  if (!projects.length) return []

  // One pass over every line item across all this customer's project invoices.
  // Avoids N invoice queries when the customer has many projects.
  const vat = !!(
    db.prepare('SELECT vat_registered FROM sender WHERE id = 1').get() as
      { vat_registered: number } | undefined
  )?.vat_registered

  const ids = projects.map((p) => p.id)
  // Drive from `invoices` (LEFT JOIN items) so invoices with zero line
  // items still count toward invoice_count, even though they contribute
  // 0 to the totals.
  const invoiceRows = db
    .prepare(
      `SELECT i.id, i.status, i.project_id, i.legacy_round5
       FROM invoices i
       WHERE i.project_id IN (${ids.map(() => '?').join(',')})`
    )
    .all(...ids) as Array<{
    id: number
    status: 'draft' | 'sent' | 'paid'
    project_id: number
    legacy_round5: number
  }>

  const items = invoiceRows.length
    ? (db
        .prepare(
          `SELECT ii.invoice_id, ii.quantity, ii.unit_price_rappen,
                ii.discount_percent, ii.mwst_percent
         FROM invoice_items ii
         WHERE ii.invoice_id IN (${invoiceRows.map(() => '?').join(',')})`
        )
        .all(...invoiceRows.map((r) => r.id)) as Array<
        Omit<ItemRow, 'invoice_id' | 'status' | 'project_id'> & { invoice_id: number }
      >)
    : []

  const itemsByInvoice = new Map<number, typeof items>()
  for (const r of items) {
    const list = itemsByInvoice.get(r.invoice_id)
    if (list) list.push(r)
    else itemsByInvoice.set(r.invoice_id, [r])
  }

  const stats = new Map<number, { count: number; invoiced: number; paid: number }>()
  for (const inv of invoiceRows) {
    const rows = itemsByInvoice.get(inv.id) ?? []
    const { totalRappen } = computeInvoiceTotals(
      rows.map((r) => ({
        quantity: r.quantity,
        unitPriceRappen: r.unit_price_rappen,
        discountPercent: r.discount_percent,
        mwstPercent: r.mwst_percent
      })),
      vat,
      !!inv.legacy_round5
    )
    const s = stats.get(inv.project_id) ?? { count: 0, invoiced: 0, paid: 0 }
    s.count += 1
    s.invoiced += totalRappen
    if (inv.status === 'paid') s.paid += totalRappen
    stats.set(inv.project_id, s)
  }

  return projects.map((p) => ({
    ...p,
    invoice_count: stats.get(p.id)?.count ?? 0,
    invoiced_rappen: stats.get(p.id)?.invoiced ?? 0,
    paid_rappen: stats.get(p.id)?.paid ?? 0
  }))
})
