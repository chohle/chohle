import Database from 'better-sqlite3'
import { beforeEach, describe, expect, it } from 'vitest'
import { runMigrations } from '../server/utils/migrate'
import { workSummary } from '../server/utils/workSummary'

let db: Database.Database

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  db.exec(`
    INSERT INTO users (id, username, role, status) VALUES (1, 'owner', 'admin', 'active'), (2, 'anna', 'member', 'active');
    INSERT INTO customers (id, name) VALUES (1, 'Muster AG');
    INSERT INTO projects (id, name, customer_id) VALUES (1, 'P', 1);
  `)
})

function invoice(status: string, due: string, by: number | null) {
  db.prepare(
    "INSERT INTO invoices (customer_id, project_id, number, title, status, issue_date, due_date, created_by) VALUES (1, 1, 'R', 'Invoice', ?, '2026-01-01', ?, ?)"
  ).run(status, due, by)
}
function quote(status: string, validUntil: string | null, by: number | null) {
  db.prepare(
    "INSERT INTO quotes (customer_id, number, title, status, issue_date, valid_until, created_by) VALUES (1, 'O', 'Quote', ?, '2026-01-01', ?, ?)"
  ).run(status, validUntil, by)
}

describe('workSummary', () => {
  it('counts what waits for someone', () => {
    invoice('draft', '2026-03-01', 2)
    invoice('sent', '2026-03-09', 1) // overdue on the 10th
    invoice('sent', '2026-03-10', 1) // due today: not overdue yet
    invoice('paid', '2026-01-01', 1)
    quote('draft', null, 2)
    quote('sent', '2026-03-17', 2) // ends within a week
    quote('sent', '2026-03-18', 1) // later
    quote('sent', '2026-03-01', 1) // already ended
    quote('sent', null, 1) // no end date
    quote('accepted', '2026-03-01', 1)

    expect(workSummary(db, 2, '2026-03-10')).toMatchObject({
      draftInvoices: 1,
      invoicesOpen: 2,
      invoicesOverdue: 1,
      draftQuotes: 1,
      quotesWaiting: 4,
      quotesExpiring: 2
    })
  })

  it('lists only the documents the user created, newest first', () => {
    invoice('draft', '2026-03-01', 2)
    quote('sent', null, 2)
    invoice('sent', '2026-03-01', 1)
    quote('draft', null, null)
    const { mine } = workSummary(db, 2, '2026-03-10')
    expect(mine.map((d) => d.kind)).toEqual(['quote', 'invoice'])
    expect(mine[0]).toMatchObject({ customer: 'Muster AG', status: 'sent', title: 'Quote' })
    expect(workSummary(db, 1, '2026-03-10').mine).toHaveLength(1)
  })
})
