// The tax-year report gatherer + ZIP builder. Seeds an in-memory db with income
// (a paid invoice + a salary payment) and two expenses (one with VAT + a receipt,
// one without), and checks the Erfolgsrechnung totals, the VAT summary, the
// missing-receipt detection, and the ZIP contents.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { beforeEach, describe, expect, it } from 'vitest'
import { unzipSync } from 'fflate'
import { runMigrations } from '../server/utils/migrate'
import { buildTaxReport } from '../server/utils/taxReport'
import { buildJournalCsv, buildTaxExportZip, CSV_HEADER } from '../server/utils/taxExportZip'

function makeDb() {
  const db = new Database(':memory:')
  runMigrations(db)
  db.pragma('foreign_keys = OFF') // seed without projects/sources scaffolding
  db.prepare('INSERT OR IGNORE INTO sender (id) VALUES (1)').run()
  db.prepare('UPDATE sender SET name = ?, vat_registered = 1 WHERE id = 1').run('chohle GmbH')

  // Income: a paid invoice (with items so VAT can be recomputed) + a salary payment.
  const customerId = Number(
    db.prepare("INSERT INTO customers (type, name) VALUES ('company','ACME AG')").run()
      .lastInsertRowid
  )
  const invId = Number(
    db
      .prepare(
        `INSERT INTO invoices (customer_id, project_id, number, status, issue_date, due_date, paid_at, total_rappen)
         VALUES (?, 1, '2024-001', 'paid', '2024-02-01', '2024-03-01', '2024-02-15', 108100)`
      )
      .run(customerId).lastInsertRowid
  )
  db.prepare(
    `INSERT INTO invoice_items (invoice_id, description, quantity, unit, unit_price_rappen, discount_percent, mwst_percent, position)
     VALUES (?, 'Consulting', 10, 'h', 10000, 0, 8.1, 0)`
  ).run(invId)

  const srcId = Number(
    db
      .prepare(
        "INSERT INTO income_sources (company, salary_rappen, payout_day, canton) VALUES ('Job AG', 500000, 25, 'ZH')"
      )
      .run().lastInsertRowid
  )
  db.prepare(
    "INSERT INTO income_payments (source_id, month, date, amount_rappen) VALUES (?, '2024-03', '2024-03-25', 500000)"
  ).run(srcId)

  // Expenses: one with VAT + a receipt, one without a receipt.
  const catId = Number(
    db
      .prepare(
        "INSERT INTO categories (name, type, color, icon) VALUES ('Büro','expense','#000','x')"
      )
      .run().lastInsertRowid
  )
  const e1 = Number(
    db
      .prepare(
        "INSERT INTO expenses (title, amount_rappen, date, category_id, vendor, vat_rate) VALUES ('Toner', 10810, '2024-04-10', ?, 'Migros', 8.1)"
      )
      .run(catId).lastInsertRowid
  )
  db.prepare(
    "INSERT INTO expenses (title, amount_rappen, date, category_id, vat_rate) VALUES ('Kaffee', 5000, '2024-05-02', ?, 0)"
  ).run(catId)

  // A real receipt file on disk so the ZIP can include it.
  db.prepare(
    "INSERT INTO attachments (expense_id, filename, stored_name, mime_type, size) VALUES (?, 'beleg.jpg', 'receipt1.jpg', 'image/jpeg', 4)"
  ).run(e1)

  return db
}

let db: ReturnType<typeof makeDb>
beforeEach(() => {
  const up = mkdtempSync(join(tmpdir(), 'chohle-up-'))
  process.env.UPLOADS_PATH = up
  writeFileSync(join(up, 'receipt1.jpg'), Buffer.from([0xff, 0xd8, 0xff, 0xd9]))
  db = makeDb()
})

describe('buildTaxReport', () => {
  it('computes the Erfolgsrechnung, VAT and missing receipts', () => {
    const r = buildTaxReport(db, 2024)

    expect(r.income.invoiceRappen).toBe(108100)
    expect(r.income.salaryRappen).toBe(500000)
    expect(r.income.totalRappen).toBe(608100)
    expect(r.expenses.totalRappen).toBe(15810)
    expect(r.netRappen).toBe(608100 - 15810)

    expect(r.expenses.byCategory).toEqual([{ name: 'Büro', totalRappen: 15810 }])

    expect(r.vat.registered).toBe(true)
    expect(r.vat.outputByRate).toEqual([{ rate: 8.1, vatRappen: 8100 }])
    expect(r.vat.outputRappen).toBe(8100)
    expect(r.vat.inputRappen).toBe(810) // 10810 * 8.1 / 108.1
    expect(r.vat.netVatRappen).toBe(7290)

    expect(r.missingReceipts).toHaveLength(1)
    expect(r.missingReceipts[0]!.title).toBe('Kaffee')
  })

  it('calculates input VAT to the Rappen, and keeps 5-Rappen rounding for old expenses', () => {
    // 100.30 gross at 8.1 %: 7.5157 exactly -> 7.52; under the old rounding 7.50.
    const insert = db.prepare(
      "INSERT INTO expenses (title, amount_rappen, date, vat_rate, legacy_round5) VALUES (?, 10030, '2023-06-01', 8.1, ?)"
    )
    insert.run('new', 0)
    insert.run('old', 1)
    const vat = Object.fromEntries(
      buildTaxReport(db, 2023).expenses.journal.map((r) => [r.title, r.inputVatRappen])
    )
    expect(vat).toEqual({ new: 752, old: 750 })
  })

  it('marks the expenses that exist when the rounding is removed, not later ones', () => {
    db.exec(`
      ALTER TABLE expenses DROP COLUMN legacy_round5;
      DELETE FROM schema_migrations WHERE name = '0059_exact_rappen_expenses';
    `)
    expect(runMigrations(db).applied).toEqual(['0059_exact_rappen_expenses'])
    db.prepare(
      "INSERT INTO expenses (title, amount_rappen, date, vat_rate) VALUES ('later', 100, '2024-06-01', 0)"
    ).run()
    expect(db.prepare('SELECT title, legacy_round5 FROM expenses ORDER BY id').all()).toEqual([
      { title: 'Toner', legacy_round5: 1 },
      { title: 'Kaffee', legacy_round5: 1 },
      { title: 'later', legacy_round5: 0 }
    ])
  })

  it('ignores another year', () => {
    expect(buildTaxReport(db, 2023).income.totalRappen).toBe(0)
    expect(buildTaxReport(db, 2023).expenses.totalRappen).toBe(0)
  })

  it('does not report a waived receipt as missing, but lists it separately', () => {
    db.prepare("UPDATE expenses SET receipt_waived = 1 WHERE title = 'Kaffee'").run()
    const r = buildTaxReport(db, 2024)
    expect(r.missingReceipts).toHaveLength(0)
    expect(r.waivedReceipts.map((w) => w.title)).toEqual(['Kaffee'])
    // Still part of the journal and the totals.
    expect(r.expenses.journal.find((j) => j.title === 'Kaffee')?.receiptWaived).toBe(true)
    expect(r.expenses.totalRappen).toBe(15810)
  })

  it('treats an expense whose receipt file is gone as missing', () => {
    // The attachment row exists but its file vanished from disk.
    rmSync(join(process.env.UPLOADS_PATH!, 'receipt1.jpg'))
    const r = buildTaxReport(db, 2024)
    expect(r.missingReceipts).toHaveLength(2) // Toner (file gone) + Kaffee (none)
  })
})

describe('buildTaxExportZip', () => {
  it('bundles the report PDF, the CSV journal and the receipt', async () => {
    const { filename, buffer } = await buildTaxExportZip(db, 2024)
    expect(filename).toBe('Steuerexport-2024.zip')
    const entries = Object.keys(unzipSync(new Uint8Array(buffer)))
    expect(entries).toContain('Steuerexport-2024.pdf')
    expect(entries).toContain('buchungen-2024.csv')
    expect(entries).not.toContain('README.txt')
    // One folder per vendor; the journal number leads the file name.
    expect(entries).toContain('belege/Migros/0001_2024-04-10.jpg')
  })
})

describe('buildJournalCsv', () => {
  const parse = (csv: string) =>
    csv
      .replace(/^\uFEFF/, '')
      .trimEnd()
      .split('\r\n')
      .map((l) => l.split(';'))

  it('lists expenses and income chronologically with receipt file and status', () => {
    const rows = parse(buildJournalCsv(buildTaxReport(db, 2024)))
    expect(rows[0]).toEqual(CSV_HEADER)
    const body = rows.slice(1)
    expect(body.map((r) => r[1])).toEqual(['2024-02-15', '2024-03-25', '2024-04-10', '2024-05-02'])
    expect(body.map((r) => r[2])).toEqual(['Ertrag', 'Ertrag', 'Aufwand', 'Aufwand'])
    // Salary row carries its payout date and a readable title.
    expect(body[1]!.slice(0, 7)).toEqual([
      '',
      '2024-03-25',
      'Ertrag',
      'Job AG',
      'Lohn März 2024',
      'Lohn',
      '5000.00'
    ])
    // Toner: receipt attached, VAT split, file name points into belege/.
    const toner = body[2]!
    expect(toner.slice(0, 10)).toEqual([
      '0001',
      '2024-04-10',
      'Aufwand',
      'Migros',
      'Toner',
      'Büro',
      '108.10',
      '8.1',
      '8.10',
      '100.00'
    ])
    expect(toner[10]).toBe('belege/Migros/0001_2024-04-10.jpg')
    expect(toner[11]).toBe('ja')
    // Kaffee: no receipt.
    expect(body[3]!.slice(10)).toEqual(['', 'fehlt'])
  })

  it('marks a waived expense as "nicht nötig" instead of "fehlt"', () => {
    db.prepare("UPDATE expenses SET receipt_waived = 1 WHERE title = 'Kaffee'").run()
    const rows = parse(buildJournalCsv(buildTaxReport(db, 2024)))
    expect(rows.at(-1)!.at(-1)).toBe('nicht nötig')
  })
})
