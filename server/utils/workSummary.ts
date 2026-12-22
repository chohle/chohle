// What a member sees on their start page: the documents that wait for
// someone, and the ones they wrote last. No amounts of the company as a whole.
import type { Database } from 'better-sqlite3'

export interface WorkDocument {
  kind: 'invoice' | 'quote'
  id: number
  number: string
  title: string
  customer: string
  status: string
  created_at: string
}

export interface WorkSummary {
  draftQuotes: number
  /** Sent and neither accepted nor declined. */
  quotesWaiting: number
  /** Of those, the ones whose validity ends within a week or has ended. */
  quotesExpiring: number
  draftInvoices: number
  /** Sent and not paid. */
  invoicesOpen: number
  /** Of those, the ones past their due date. */
  invoicesOverdue: number
  /** The latest invoices and quotes this user created. */
  mine: WorkDocument[]
}

export function workSummary(db: Database, userId: number, today: string): WorkSummary {
  const count = (sql: string, ...args: unknown[]) =>
    (db.prepare(`SELECT COUNT(*) AS n FROM ${sql}`).get(...args) as { n: number }).n
  const soon = new Date(`${today}T00:00:00Z`)
  soon.setUTCDate(soon.getUTCDate() + 7)

  const mine = db
    .prepare(
      `SELECT * FROM (
         SELECT 'invoice' AS kind, i.id, i.number, i.title, c.name AS customer, i.status, i.created_at
           FROM invoices i JOIN customers c ON c.id = i.customer_id WHERE i.created_by = ?
         UNION ALL
         SELECT 'quote', q.id, q.number, q.title, c.name, q.status, q.created_at
           FROM quotes q JOIN customers c ON c.id = q.customer_id WHERE q.created_by = ?
       ) ORDER BY created_at DESC, kind DESC, id DESC LIMIT 8`
    )
    .all(userId, userId) as WorkDocument[]

  return {
    draftQuotes: count("quotes WHERE status = 'draft'"),
    quotesWaiting: count("quotes WHERE status = 'sent'"),
    quotesExpiring: count(
      "quotes WHERE status = 'sent' AND valid_until IS NOT NULL AND valid_until <= ?",
      soon.toISOString().slice(0, 10)
    ),
    draftInvoices: count("invoices WHERE status = 'draft'"),
    invoicesOpen: count("invoices WHERE status = 'sent'"),
    invoicesOverdue: count("invoices WHERE status = 'sent' AND due_date < ?", today),
    mine
  }
}
