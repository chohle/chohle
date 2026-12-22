import Database from 'better-sqlite3'
import { beforeEach, describe, expect, it } from 'vitest'
import { runMigrations } from '../server/utils/migrate'
import { openInvoices } from '../server/utils/openInvoices'

let db: Database.Database

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  db.exec(`
    INSERT INTO customers (id, name) VALUES (1, 'Studio Nord');
    INSERT INTO projects (id, customer_id, name) VALUES (1, 1, 'Website');
    INSERT INTO invoices (id, customer_id, project_id, number, status, issue_date, due_date) VALUES
      (1, 1, 1, 'A', 'sent', '2026-11-01', '2026-12-01'),
      (2, 1, 1, 'B', 'sent', '2026-12-10', '2027-01-09'),
      (3, 1, 1, 'C', 'draft', '2026-12-10', '2026-12-11'),
      (4, 1, 1, 'D', 'paid', '2026-10-01', '2026-10-31');
    INSERT INTO invoice_items (invoice_id, quantity, unit_price_rappen) VALUES
      (1, 2, 50000), (2, 1, 30000), (2, 1, 5000), (3, 1, 99900), (4, 1, 77700);
  `)
})

describe('openInvoices', () => {
  it('adds up sent invoices only, and the ones past their due date', () => {
    expect(openInvoices(db, '2026-12-23')).toEqual({ open: 135000, overdue: 100000 })
  })

  it('does not call an invoice overdue on its due date', () => {
    expect(openInvoices(db, '2026-12-01').overdue).toBe(0)
  })

  it('adds VAT for a VAT-registered sender', () => {
    db.exec('INSERT OR IGNORE INTO sender (id) VALUES (1); UPDATE sender SET vat_registered = 1')
    expect(openInvoices(db, '2026-12-23')).toEqual({ open: 145935, overdue: 108100 })
  })
})
