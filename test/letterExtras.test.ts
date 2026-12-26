import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { deleteLetter, requireLetter, sameLetters } from '../server/utils/letter'
import { runMigrations } from '../server/utils/migrate'
import { addressProblems } from '../shared/utils/letter'

function makeDb() {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  const customer = Number(
    db
      .prepare(
        "INSERT INTO customers (type, name, country, language, payment_term_days) VALUES ('company', 'ACME AG', 'CH', 'de', 30)"
      )
      .run().lastInsertRowid
  )
  const project = Number(
    db
      .prepare("INSERT INTO projects (customer_id, name, stage) VALUES (?, 'Website', 'won')")
      .run(customer).lastInsertRowid
  )
  const invoice = Number(
    db
      .prepare(
        "INSERT INTO invoices (customer_id, project_id, number, status, issue_date, due_date) VALUES (?, ?, '2026-001', 'sent', '2026-01-01', '2026-01-31')"
      )
      .run(customer, project).lastInsertRowid
  )
  return { db, customer, invoice }
}

function addLetter(
  db: Database.Database,
  values: Record<string, unknown> = {}
): ReturnType<typeof requireLetter> {
  const row = {
    recipient: 'ACME AG\nBahnhofstrasse 1\n8000 Zürich',
    language: 'de',
    letter_date: '2026-12-01',
    subject: 'Hello',
    body: 'Text',
    closing: 'Freundliche Grüsse',
    status: 'final',
    ...values
  }
  const keys = Object.keys(row)
  const id = Number(
    db
      .prepare(
        `INSERT INTO letters (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`
      )
      .run(...Object.values(row)).lastInsertRowid
  )
  return requireLetter(db, id)
}

const count = (db: Database.Database, table: string) =>
  (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n

describe('deleteLetter', () => {
  it('deletes a finished letter that ePost does not have', () => {
    const { db } = makeDb()
    expect(deleteLetter(db, addLetter(db))).toEqual({ levelTakenBack: false })
    expect(deleteLetter(db, addLetter(db, { post_status: 'ERROR' }))).toEqual({
      levelTakenBack: false
    })
    expect(count(db, 'letters')).toBe(0)
  })

  it('keeps a letter that was handed to ePost', () => {
    const { db } = makeDb()
    for (const post_status of ['SENDING', 'UNKNOWN', 'CREATED', 'DELIVERED']) {
      expect(() => deleteLetter(db, addLetter(db, { post_status }))).toThrow(/ePost/)
    }
    expect(count(db, 'letters')).toBe(4)
  })

  it('takes the level of a reminder letter back', () => {
    const { db, invoice } = makeDb()
    db.prepare(
      "INSERT INTO invoice_reminders (invoice_id, level, subject, body) VALUES (?, 1, 'Hello', 'Text')"
    ).run(invoice)
    const letter = addLetter(db, { invoice_id: invoice, reminder_level: 1 })
    expect(deleteLetter(db, letter)).toEqual({ levelTakenBack: true })
    expect(count(db, 'invoice_reminders')).toBe(0)
    expect(count(db, 'letters')).toBe(0)
  })

  it('refuses when a later reminder followed, and changes nothing', () => {
    const { db, invoice } = makeDb()
    const add = db.prepare(
      "INSERT INTO invoice_reminders (invoice_id, level, subject, body) VALUES (?, ?, 'Hello', 'Text')"
    )
    add.run(invoice, 1)
    add.run(invoice, 2)
    const letter = addLetter(db, { invoice_id: invoice, reminder_level: 1 })
    expect(() => deleteLetter(db, letter)).toThrow(/later reminder/)
    expect(count(db, 'invoice_reminders')).toBe(2)
    expect(count(db, 'letters')).toBe(1)
  })

  it('leaves the reminders alone when a reminder draft is deleted', () => {
    const { db, invoice } = makeDb()
    db.prepare(
      "INSERT INTO invoice_reminders (invoice_id, level, subject, body) VALUES (?, 1, 'Hello', 'Text')"
    ).run(invoice)
    deleteLetter(db, addLetter(db, { invoice_id: invoice, reminder_level: 2, status: 'draft' }))
    expect(count(db, 'invoice_reminders')).toBe(1)
  })
})

describe('sameLetters', () => {
  it('finds other letters with the same recipient, subject and text', () => {
    const { db } = makeDb()
    const first = addLetter(db)
    const second = addLetter(db, { status: 'draft', letter_date: '2026-12-05' })
    addLetter(db, { body: 'Another text' })
    addLetter(db, { recipient: 'Someone else\nWeg 2\n3000 Bern' })
    expect(sameLetters(db, second)).toEqual([
      { id: first.id, letter_date: '2026-12-01', status: 'final' }
    ])
    expect(sameLetters(db, addLetter(db, { body: '', status: 'draft' }))).toEqual([])
  })
})

describe('addressProblems', () => {
  it('accepts a Swiss address, with or without a contact person', () => {
    expect(addressProblems('ACME AG\nBahnhofstrasse 1\n8000 Zürich')).toEqual([])
    expect(addressProblems('ACME AG\nAnna Keller\nPostfach\n3001 Bern')).toEqual([])
    expect(addressProblems('ACME AG\nIm Dorf 3\nFL-9490 Vaduz')).toEqual([])
  })

  it('accepts an address abroad with the country on the last line', () => {
    expect(addressProblems('ACME GmbH\nHauptstrasse 5\n10115 Berlin\nDE')).toEqual([])
    expect(addressProblems('ACME Ltd\n1 High Street\nLondon SW1A 1AA\nUnited Kingdom')).toEqual([])
  })

  it('names what is missing', () => {
    expect(addressProblems('ACME AG\n8000 Zürich')).toEqual(['short'])
    expect(addressProblems('ACME AG\nBahnhofstrasse 1\nZürich')).toEqual(['zip'])
    expect(addressProblems('ACME AG\nBahnhofstrasse 1\n800 Zürich')).toEqual(['zip'])
    expect(addressProblems('')).toEqual(['short', 'zip'])
    expect(addressProblems('a\nb\nc\nd\ne\nf\n8000 Zürich')).toEqual(['many'])
  })
})
