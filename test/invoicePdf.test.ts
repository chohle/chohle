import Database from 'better-sqlite3'
import { SwissQRBill } from 'swissqrbill/pdf'
import { expect, it, vi } from 'vitest'
import { runMigrations } from '../server/utils/migrate'
import { generateInvoicePdf } from '../server/utils/invoicePdf'

it('prints the QR-bill in black, below a grey contact line', async () => {
  const db = new Database(':memory:')
  runMigrations(db)
  db.exec(`
    INSERT OR IGNORE INTO sender (id) VALUES (1);
    UPDATE sender SET name = 'chohle GmbH', email = 'hello@example.ch', iban = 'CH9300762011623852957';
    INSERT INTO customers (id, name) VALUES (1, 'Studio Nord');
    INSERT INTO projects (id, customer_id, name) VALUES (1, 1, 'Website');
    INSERT INTO invoices (id, customer_id, project_id, number, status, issue_date, due_date)
      VALUES (1, 1, 1, 'A', 'sent', '2026-11-01', '2026-12-01');
    INSERT INTO invoice_items (invoice_id, quantity, unit_price_rappen) VALUES (1, 1, 50000);
  `)
  vi.stubGlobal('useDb', () => db)
  let colour: unknown
  vi.spyOn(SwissQRBill.prototype, 'attachTo').mockImplementation((doc) => {
    colour = (doc as unknown as { _fillColor: [unknown] })._fillColor[0]
  })
  await generateInvoicePdf(1)
  expect(colour).toBe('#000')
})
