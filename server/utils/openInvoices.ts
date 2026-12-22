import type Database from 'better-sqlite3'
import { computeInvoiceTotals } from '../../shared/utils/invoice'

export interface OpenInvoices {
  /** Total of the invoices that are sent and not yet paid. */
  open: number
  /** The part of it that was due before `today`. */
  overdue: number
}

/** What customers still owe on `today` (YYYY-MM-DD): sent, unpaid invoices. */
export function openInvoices(db: Database.Database, today: string): OpenInvoices {
  const invoices = db
    .prepare("SELECT id, due_date, legacy_round5 FROM invoices WHERE status = 'sent'")
    .all() as { id: number; due_date: string; legacy_round5: number }[]
  const items = db
    .prepare(
      `SELECT it.invoice_id, it.quantity, it.unit_price_rappen, it.discount_percent, it.mwst_percent
       FROM invoice_items it JOIN invoices i ON i.id = it.invoice_id WHERE i.status = 'sent'`
    )
    .all() as {
    invoice_id: number
    quantity: number
    unit_price_rappen: number
    discount_percent: number
    mwst_percent: number
  }[]
  const vat = !!(
    db.prepare('SELECT vat_registered FROM sender WHERE id = 1').get() as
      { vat_registered: number } | undefined
  )?.vat_registered

  let open = 0
  let overdue = 0
  for (const inv of invoices) {
    const { totalRappen } = computeInvoiceTotals(
      items
        .filter((it) => it.invoice_id === inv.id)
        .map((it) => ({
          quantity: it.quantity,
          unitPriceRappen: it.unit_price_rappen,
          discountPercent: it.discount_percent,
          mwstPercent: it.mwst_percent
        })),
      vat,
      !!inv.legacy_round5
    )
    open += totalRappen
    if (inv.due_date < today) overdue += totalRappen
  }
  return { open, overdue }
}
