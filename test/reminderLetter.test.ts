import { readFileSync } from 'node:fs'
import Database from 'better-sqlite3'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { runMigrations } from '../server/utils/migrate'
import { appendInvoice, generateInvoicePdf, loadInvoiceForPdf } from '../server/utils/invoicePdf'
import { renderLetterPdf } from '../server/utils/letterPdf'
import {
  prepareReminder,
  recordReminderLetter,
  reminderLetterText,
  reminderState,
  startReminderLetter
} from '../server/utils/reminders'

vi.stubGlobal('createError', (e: { statusCode: number; statusMessage: string }) =>
  Object.assign(new Error(e.statusMessage), e)
)

let db: Database.Database
let invoiceId: number

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  db.prepare('INSERT OR IGNORE INTO sender (id) VALUES (1)').run()
  db.prepare(
    `UPDATE sender SET name = 'chohle GmbH', street = 'Seestrasse 1', zip = '8002', city = 'Zürich',
            iban = 'CH9300762011623852957', vat_registered = 1`
  ).run()
  // No email address: the case the letter is for.
  const customer = db
    .prepare(
      `INSERT INTO customers (type, name, street, zip, city, country, language)
       VALUES ('company', 'Müller & Co', 'Bahnhofstrasse 1', '8001', 'Zürich', 'CH', 'de')`
    )
    .run().lastInsertRowid
  const project = db
    .prepare(
      "INSERT INTO projects (name, customer_id, direction, stage) VALUES ('P', ?, 'sales', 'proposal')"
    )
    .run(customer).lastInsertRowid
  invoiceId = Number(
    db
      .prepare(
        `INSERT INTO invoices (customer_id, project_id, number, title, issue_date, due_date, status)
         VALUES (?, ?, '2026-001', 'Website', '2026-01-01', '2026-01-31', 'sent')`
      )
      .run(customer, project).lastInsertRowid
  )
  db.prepare(
    `INSERT INTO invoice_items (invoice_id, description, quantity, unit, unit_price_rappen, discount_percent, mwst_percent)
     VALUES (?, 'Arbeit', 1, 'Std', 100000, 0, 8.1)`
  ).run(invoiceId)
})

const letter = (level: 1 | 2 | 3) => ({
  invoice_id: invoiceId as number | null,
  reminder_level: level,
  reminder_total_rappen: 108100,
  subject: 's',
  body: 'b'
})

describe('prepareReminder', () => {
  it('prepares the next level for a customer without an email address', () => {
    const r = prepareReminder(db, invoiceId)
    expect(r.level).toBe(1)
    expect(r.customerEmail).toBeNull()
    // Computed from the lines: the stored total is empty until payment.
    expect(r.context.amountChf).toMatch(/^1.081\.00$/)
  })

  it.each([
    ["status = 'paid'", /already paid/],
    ["status = 'draft'", /Send the invoice first/],
    ["due_date = '2999-01-01'", /not yet overdue/]
  ])('refuses an invoice with %s', (set, message) => {
    db.prepare(`UPDATE invoices SET ${set} WHERE id = ?`).run(invoiceId)
    expect(() => prepareReminder(db, invoiceId)).toThrow(message)
  })

  it('refuses without a valid IBAN', () => {
    db.prepare("UPDATE sender SET iban = ''").run()
    expect(() => prepareReminder(db, invoiceId)).toThrow(/IBAN/)
  })

  it('stops after the third level', () => {
    for (const level of [1, 2, 3] as const) recordReminderLetter(db, letter(level))
    expect(() => prepareReminder(db, invoiceId)).toThrow(/All three/)
  })
})

describe('reminderLetterText', () => {
  it('turns the standard template into a letter with one sign-off', () => {
    const { template, context } = prepareReminder(db, invoiceId)
    const text = reminderLetterText(template, context, 'Kind regards')
    expect(text.subject).toBe('Zahlungserinnerung Rechnung 2026-001')
    expect(text.closing).toBe('Freundliche Grüsse')
    expect(text.body).toMatch(/^Guten Tag Müller & Co\n\nvermutlich entgangen: /)
    expect(text.body).toMatch(/zu überweisen\.$/)
    expect(text.body).not.toMatch(/<|&amp;|\{/)
  })

  const context = {
    customerName: 'A <b>B</b>',
    invoiceNumber: '1',
    amountChf: '1.00',
    issuedDate: '2026-01-01',
    dueDate: '2026-01-31',
    daysOverdue: 3,
    senderName: 'S'
  }
  const convert = (body: string) => reminderLetterText({ subject: '', body }, context, 'Default')

  it('takes a sign-off whose name stands in a paragraph of its own', () => {
    expect(convert('<p>Bitte zahlen.</p><p>Beste Grüsse</p><p>{sender}</p>')).toMatchObject({
      body: 'Bitte zahlen.',
      closing: 'Beste Grüsse'
    })
  })

  it('keeps the last sentence when only the name follows it, or nothing', () => {
    expect(convert('<p>Bitte zahlen.</p><p>{sender}</p>')).toMatchObject({
      body: 'Bitte zahlen.',
      closing: 'Default'
    })
    expect(convert('<p>Bitte zahlen</p>')).toMatchObject({
      body: 'Bitte zahlen',
      closing: 'Default'
    })
  })

  it('takes a sign-off with the name on the same line', () => {
    expect(convert('<p>Bitte zahlen.</p><p>Beste Grüsse {sender}</p>')).toMatchObject({
      body: 'Bitte zahlen.',
      closing: 'Beste Grüsse'
    })
    // A sentence that ends in the name is not a sign-off.
    expect(
      convert(`<p>${'Bitte zahlen Sie den offenen Betrag '.repeat(3)}an {sender}</p>`)
    ).toMatchObject({
      body: expect.stringMatching(/an S$/),
      closing: 'Default'
    })
  })

  it('keeps list entries on lines of their own and a name as it is written', () => {
    expect(convert('<p>{customer}</p><ul><li>eins</li><li>zwei</li></ul>').body).toBe(
      'A <b>B</b>\n\n- eins\n- zwei'
    )
  })
})

describe('startReminderLetter', () => {
  it('writes the draft from the customer, the template and the invoice', () => {
    const id = startReminderLetter(db, invoiceId, null)
    expect(db.prepare('SELECT * FROM letters WHERE id = ?').get(id)).toMatchObject({
      recipient: 'Müller & Co\nBahnhofstrasse 1\n8001 Zürich',
      language: 'de',
      subject: 'Zahlungserinnerung Rechnung 2026-001',
      closing: 'Freundliche Grüsse',
      status: 'draft',
      invoice_id: invoiceId,
      reminder_level: 1,
      reminder_total_rappen: 108100
    })
    expect(reminderState(db, invoiceId).count).toBe(0)
  })

  it('opens the draft of the same level again, and starts a new one for the next', () => {
    const id = startReminderLetter(db, invoiceId, null)
    db.prepare("UPDATE letters SET body = 'changed' WHERE id = ?").run(id)
    expect(startReminderLetter(db, invoiceId, null)).toBe(id)
    expect(db.prepare('SELECT body FROM letters').all()).toEqual([{ body: 'changed' }])
    recordReminderLetter(db, letter(1))
    expect(startReminderLetter(db, invoiceId, null)).not.toBe(id)
  })
})

describe('recordReminderLetter', () => {
  it('refuses when the invoice asks for another amount than the letter', () => {
    db.prepare('UPDATE invoice_items SET unit_price_rappen = 50000').run()
    expect(() => recordReminderLetter(db, letter(1))).toThrow(/amount changed/)
    expect(reminderState(db, invoiceId).count).toBe(0)
  })

  it('counts as the sent level', () => {
    recordReminderLetter(db, letter(1))
    expect(reminderState(db, invoiceId).count).toBe(1)
    expect(prepareReminder(db, invoiceId).level).toBe(2)
  })

  it('refuses a level that went out in the meantime', () => {
    db.prepare(
      "INSERT INTO invoice_reminders (invoice_id, level, subject, body) VALUES (?, 1, '', '')"
    ).run(invoiceId)
    expect(() => recordReminderLetter(db, letter(1))).toThrow(/already sent/)
    expect(reminderState(db, invoiceId).count).toBe(1)
  })

  it('refuses when the invoice was paid or deleted in the meantime', () => {
    db.prepare("UPDATE invoices SET status = 'paid' WHERE id = ?").run(invoiceId)
    expect(() => recordReminderLetter(db, letter(1))).toThrow(/already paid/)
    expect(() => recordReminderLetter(db, { ...letter(1), invoice_id: null })).toThrow(/no longer/)
  })
})

describe('letters table', () => {
  const draft = () =>
    db
      .prepare(
        "INSERT INTO letters (letter_date, invoice_id, reminder_level) VALUES ('2026-03-01', ?, 1)"
      )
      .run(invoiceId)

  it('holds one open draft per invoice and level', () => {
    draft()
    expect(draft).toThrow(/UNIQUE/)
    db.prepare("UPDATE letters SET status = 'final'").run()
    expect(draft).not.toThrow()
  })

  it('keeps the letter when the invoice is deleted', () => {
    draft()
    db.prepare('DELETE FROM invoices WHERE id = ?').run(invoiceId)
    expect(db.prepare('SELECT invoice_id, reminder_level FROM letters').get()).toEqual({
      invoice_id: null,
      reminder_level: 1
    })
  })
})

describe('letter with the invoice behind it', () => {
  const font = (name: string) => readFileSync(`server/assets/fonts/${name}.ttf`)
  const pages = (pdf: Buffer) => pdf.toString('latin1').match(/\/Type \/Page\b/g)!.length

  it('is one PDF/A with every font embedded', async () => {
    const invoice = await loadInvoiceForPdf(db, invoiceId)
    const pdf = await renderLetterPdf(
      {
        recipient: 'Müller & Co',
        language: 'de',
        format: 'c5',
        windowSide: 'right',
        date: '2026-03-01',
        subject: 'Mahnung',
        body: 'Text',
        closing: 'Freundliche Grüsse',
        sender: {
          name: 'chohle GmbH',
          street: 'Seestrasse 1',
          zip: '8002',
          city: 'Zürich',
          phone: '',
          email: '',
          website: ''
        },
        fonts: { regular: font('Geist-Regular'), bold: font('Geist-Bold') }
      },
      (doc) => {
        doc.registerFont('Liberation Sans', font('LiberationSans-Regular'))
        doc.registerFont('Liberation Sans-Bold', font('LiberationSans-Bold'))
        appendInvoice(doc, invoice, 'Liberation Sans')
      }
    )
    const text = pdf.toString('latin1')
    expect(pages(pdf)).toBe(2)
    expect(text).toContain('<pdfaid:part>2</pdfaid:part>')
    expect(text).toContain('LiberationSans')
    expect(text).not.toContain('/Helvetica')
  })

  it('leaves the invoice on its own as it was', async () => {
    vi.stubGlobal('useDb', () => db)
    const pdf = await generateInvoicePdf(invoiceId)
    expect(pages(pdf)).toBe(1)
    expect(pdf.toString('latin1')).toContain('/Helvetica')
  })
})
