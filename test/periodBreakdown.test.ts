import Database from 'better-sqlite3'
import { beforeEach, describe, expect, it } from 'vitest'
import { runMigrations } from '../server/utils/migrate'
import { periodBreakdown } from '../server/utils/periodBreakdown'

let db: Database.Database

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  db.exec(`
    DELETE FROM categories;
    INSERT INTO categories (id, name, type, color, icon) VALUES (1, 'Rent', 'expense', '#000', 'i'), (2, 'Office', 'expense', '#000', 'i');
    INSERT INTO expenses (date, amount_rappen, title, category_id) VALUES
      ('2026-06-30', 99900, 'before the period', 1),
      ('2026-07-01', 165000, 'rent', 1),
      ('2026-09-15', 165000, 'rent', 1),
      ('2026-08-03', 4050, 'paper', 2),
      ('2026-09-30', 1200, 'no category', NULL),
      ('2026-10-01', 77700, 'after the period', 2);
    INSERT INTO income_sources (id, company, salary_rappen, payout_day, canton) VALUES (1, 'Helvetia', 680000, 25, 'ZH'), (2, 'Studio Nord', 240000, 30, 'ZH');
    INSERT INTO income_payments (source_id, month, date, amount_rappen) VALUES
      (1, '2026-06', '2026-06-25', 680000),
      (1, '2026-07', '2026-07-24', 680000),
      (1, '2026-08', '2026-08-25', 680000);
  `)
})

describe('periodBreakdown', () => {
  it('sums expenses per category inside the months, largest first', () => {
    expect(periodBreakdown(db, '2026-07', '2026-09').byCategory).toEqual([
      { name: 'Rent', total: 330000 },
      { name: 'Office', total: 4050 },
      { name: 'Uncategorized', total: 1200 }
    ])
  })

  it('lists every income source with what it paid in the months', () => {
    expect(periodBreakdown(db, '2026-07', '2026-09').recurring).toEqual([
      { company: 'Helvetia', total: 1360000, payments: 2 },
      { company: 'Studio Nord', total: 0, payments: 0 }
    ])
  })
})
