import { invoiceTotalRappen } from '../utils/reminders'

// Activity feed: composed on the fly from invoices / expenses / salaries
// so we don't need a separate event store. Returns the merged, sorted
// stream truncated to a sensible cap.

type Kind = 'paid' | 'sent' | 'overdue' | 'expense' | 'salary'

// The page writes the sentence, in the language of the app.
interface ActivityEvent {
  id: string
  kind: Kind
  at: string // ISO date (YYYY-MM-DD)
  number?: string // invoice
  name: string // who it is about: customer, vendor or company
  category?: string // expense
  amount_rappen: number
  link?: string
}

const MAX_EVENTS = 200

export default defineEventHandler(async (event) => {
  await requireUserSession(event)
  const db = useDb()
  const today = businessDay()

  // Constrain queries to the last year so the feed doesn't degrade as the
  // workspace ages. Custom-month picks before this window will fall outside
  // the response — acceptable for now, can become a query param later.
  // --- Invoices (sent + paid + overdue) ---
  const invoices = db
    .prepare(
      `SELECT i.id, i.number, i.status, i.issue_date, i.due_date, i.paid_at,
            i.total_rappen, i.legacy_round5, c.name AS customer_name
     FROM invoices i
     JOIN customers c ON c.id = i.customer_id
     WHERE i.status IN ('sent', 'paid')
       AND (
         i.issue_date >= date('now', '-1 year')
         OR i.paid_at >= date('now', '-1 year')
         OR i.due_date >= date('now', '-1 year')
       )`
    )
    .all() as Array<{
    id: number
    number: string | null
    status: 'sent' | 'paid'
    issue_date: string
    due_date: string
    paid_at: string | null
    total_rappen: number | null
    legacy_round5: number
    customer_name: string
  }>
  const sender = db.prepare('SELECT vat_registered FROM sender WHERE id = 1').get() as
    { vat_registered: number } | undefined

  // --- Expenses ---
  const expenses = db
    .prepare(
      `SELECT e.id, e.title, e.amount_rappen, e.date, e.vendor,
            c.name AS category_name
     FROM expenses e
     LEFT JOIN categories c ON c.id = e.category_id
     WHERE e.date >= date('now', '-1 year')`
    )
    .all() as Array<{
    id: number
    title: string
    amount_rappen: number
    date: string
    vendor: string | null
    category_name: string | null
  }>

  // --- Salaries ---
  const salaries = db
    .prepare(
      `SELECT p.id, p.date, p.amount_rappen, s.company
     FROM income_payments p
     JOIN income_sources s ON s.id = p.source_id
     WHERE p.date >= date('now', '-1 year')`
    )
    .all() as Array<{
    id: number
    date: string
    amount_rappen: number
    company: string
  }>

  const events: ActivityEvent[] = []

  for (const inv of invoices) {
    const amount = invoiceTotalRappen(db, inv.id, inv, !!sender?.vat_registered)
    const invoice = { number: inv.number || '—', name: inv.customer_name }
    const link = `/invoices/${inv.id}`

    // Sent — also synthesised for paid invoices (a paid invoice was sent first).
    events.push({
      id: `inv-${inv.id}-sent`,
      kind: 'sent',
      at: inv.issue_date,
      ...invoice,
      amount_rappen: amount,
      link
    })

    if (inv.status === 'paid' && inv.paid_at) {
      events.push({
        id: `inv-${inv.id}-paid`,
        kind: 'paid',
        at: inv.paid_at.slice(0, 10),
        ...invoice,
        amount_rappen: amount,
        link
      })
    } else if (inv.status === 'sent' && inv.due_date < today) {
      // Overdue is recorded as of the due date itself.
      events.push({
        id: `inv-${inv.id}-overdue`,
        kind: 'overdue',
        at: inv.due_date,
        ...invoice,
        amount_rappen: amount,
        link
      })
    }
  }

  for (const e of expenses) {
    events.push({
      id: `exp-${e.id}`,
      kind: 'expense',
      at: e.date,
      name: e.vendor || e.title || '—',
      category: e.category_name ?? undefined,
      amount_rappen: e.amount_rappen
    })
  }

  for (const s of salaries) {
    events.push({
      id: `sal-${s.id}`,
      kind: 'salary',
      at: s.date,
      name: s.company,
      amount_rappen: s.amount_rappen
    })
  }

  events.sort((a, b) => b.at.localeCompare(a.at))
  const limited = events.slice(0, MAX_EVENTS)

  // Money in/out per day over the full window, so the client can total any
  // period (presets or a custom range) without a refetch. Built from the
  // untruncated list, like `counts`, so the numbers stay exact past MAX_EVENTS.
  const daily: Record<string, { in_rappen: number; out_rappen: number }> = {}
  for (const e of events) {
    if (e.kind !== 'paid' && e.kind !== 'salary' && e.kind !== 'expense') continue
    const day = (daily[e.at] ??= { in_rappen: 0, out_rappen: 0 })
    if (e.kind === 'expense') day.out_rappen += e.amount_rappen
    else day.in_rappen += e.amount_rappen
  }

  // Counts reflect the full window so the filter sidebar stays accurate
  // when the response is truncated to MAX_EVENTS.
  const counts: Record<Kind, number> = { paid: 0, sent: 0, overdue: 0, expense: 0, salary: 0 }
  for (const e of events) counts[e.kind]++

  return { events: limited, counts, daily }
})
