import Database from 'better-sqlite3'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { runMigrations } from '../server/utils/migrate'

let db: Database.Database

vi.stubGlobal('defineEventHandler', (handler: unknown) => handler)
vi.stubGlobal('requireUserSession', async () => ({}))
vi.stubGlobal('businessDay', () => day(0))
vi.stubGlobal('useDb', () => db)

const { default: handler } = await import('../server/api/activity.get')
const feed = handler as unknown as () => Promise<{
  events: { id: string; kind: string; amount_rappen: number }[]
  daily: Record<string, { in_rappen: number; out_rappen: number }>
}>

// The feed covers the last year, so the dates follow the clock.
function day(offset: number): string {
  return new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10)
}

beforeEach(() => {
  db = new Database(':memory:')
  runMigrations(db)
  db.exec(`
    INSERT OR IGNORE INTO sender (id) VALUES (1);
    UPDATE sender SET vat_registered = 1;
    INSERT INTO customers (id, name) VALUES (1, 'Studio Nord');
    INSERT INTO projects (id, customer_id, name) VALUES (1, 1, 'Website');
    INSERT INTO invoices (id, customer_id, project_id, number, status, issue_date, due_date, paid_at, total_rappen) VALUES
      (1, 1, 1, 'A', 'sent', '${day(-10)}', '${day(20)}', NULL, NULL),
      (2, 1, 1, 'B', 'sent', '${day(-40)}', '${day(-10)}', NULL, NULL),
      (3, 1, 1, 'C', 'paid', '${day(-40)}', '${day(-10)}', '${day(-5)}', 77700);
    INSERT INTO invoice_items (invoice_id, quantity, unit_price_rappen) VALUES
      (1, 1, 30000), (2, 2, 50000), (3, 1, 99900);
  `)
})

describe('activity feed', () => {
  it('shows an open invoice with the total of its lines and a paid one with its stored total', async () => {
    const { events } = await feed()
    expect(Object.fromEntries(events.map((e) => [e.id, e.amount_rappen]))).toEqual({
      'inv-1-sent': 32430,
      'inv-2-sent': 108100,
      'inv-2-overdue': 108100,
      'inv-3-sent': 77700,
      'inv-3-paid': 77700
    })
  })

  it('returns names as they are written, for the page to put into a sentence', async () => {
    db.exec("UPDATE customers SET name = 'A*B_C'")
    db.prepare(
      "INSERT INTO expenses (title, amount_rappen, date) VALUES ('Zugbillett', 4500, ?)"
    ).run(day(-1))
    const { events } = await feed()
    expect(events[0]).toEqual({
      id: 'exp-1',
      kind: 'expense',
      at: day(-1),
      name: 'Zugbillett',
      category: undefined,
      amount_rappen: 4500
    })
    expect(events.find((e) => e.kind === 'paid')).toMatchObject({ number: 'C', name: 'A*B_C' })
  })

  it('counts only the paid invoice as money in', async () => {
    const { daily } = await feed()
    expect(daily).toEqual({ [day(-5)]: { in_rappen: 77700, out_rappen: 0 } })
  })
})
