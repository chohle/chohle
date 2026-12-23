import type { Database } from 'better-sqlite3'
import { readImageUpload } from './uploads'
import { renderLetterPdf } from './letterPdf'

export interface LetterInput {
  recipient: string
  language: string
  format: 'c5' | 'c4'
  windowSide: 'left' | 'right'
  date: string
  subject: string
  body: string
  closing: string
}

const LANGUAGES = ['de', 'fr', 'it', 'en']

function text(value: unknown, max: number, what: string): string {
  if (value != null && typeof value !== 'string') {
    throw createError({ statusCode: 400, statusMessage: `Invalid ${what}` })
  }
  const s = (value ?? '').replace(/\r\n/g, '\n').trim()
  if (s.length > max) throw createError({ statusCode: 400, statusMessage: `${what} is too long` })
  return s
}

/** The editable part of a letter, checked. */
export function parseLetter(body: Record<string, unknown>): LetterInput {
  const date = String(body?.date ?? '')
  // A real calendar day: 2026-02-30 parses, but as the 2nd of March.
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00Z`) : null
  if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid date' })
  }
  const pick = <T extends string>(value: unknown, allowed: readonly T[], what: string): T => {
    if (!allowed.includes(value as T)) {
      throw createError({ statusCode: 400, statusMessage: `Invalid ${what}` })
    }
    return value as T
  }
  return {
    recipient: text(body?.recipient, 600, 'recipient'),
    language: pick(body?.language, LANGUAGES, 'language'),
    format: pick(body?.format, ['c5', 'c4'] as const, 'format'),
    windowSide: pick(body?.windowSide, ['left', 'right'] as const, 'window side'),
    date,
    subject: text(body?.subject, 200, 'subject'),
    body: text(body?.body, 20_000, 'text'),
    closing: text(body?.closing, 200, 'closing')
  }
}

export interface TemplateInput {
  name: string
  subject: string
  body: string
  closing: string
}

export function parseLetterTemplate(body: Record<string, unknown>): TemplateInput {
  const name = text(body?.name, 80, 'name')
  if (!name) throw createError({ statusCode: 400, statusMessage: 'A template needs a name' })
  return {
    name,
    subject: text(body?.subject, 200, 'subject'),
    body: text(body?.body, 20_000, 'text'),
    closing: text(body?.closing, 200, 'closing')
  }
}

/** The PDF of a letter with the sender and logo as they are now. */
export async function letterPdf(db: Database, letter: LetterInput): Promise<Buffer> {
  const sender = (db.prepare('SELECT * FROM sender WHERE id = 1').get() ?? {}) as Record<
    string,
    string | null
  >
  return renderLetterPdf({
    ...letter,
    sender: {
      name: sender.name ?? '',
      street: sender.street ?? '',
      zip: sender.zip ?? '',
      city: sender.city ?? '',
      phone: sender.phone ?? '',
      email: sender.email ?? '',
      website: sender.website ?? ''
    },
    logo: await readImageUpload(sender.logo_path)
  })
}

interface LetterRow {
  id: number
  customer_id: number | null
  recipient: string
  language: string
  format: 'c5' | 'c4'
  window_side: 'left' | 'right'
  letter_date: string
  subject: string
  body: string
  closing: string
  status: 'draft' | 'final'
  finalized_at: string | null
  created_by: number | null
  created_at: string
}

const COLUMNS =
  'id, customer_id, recipient, language, format, window_side, letter_date, subject, body, closing, status, finalized_at, created_by, created_at'

/** A letter without its stored PDF, or a 404. */
export function requireLetter(db: Database, id: number): LetterRow {
  const row = db.prepare(`SELECT ${COLUMNS} FROM letters WHERE id = ?`).get(id) as
    LetterRow | undefined
  if (!row) throw createError({ statusCode: 404, statusMessage: 'Not found' })
  return row
}

/** A finished letter is a record of what was sent: it cannot be changed or deleted. */
export function requireDraft(db: Database, id: number): LetterRow {
  const row = requireLetter(db, id)
  if (row.status !== 'draft') {
    throw createError({ statusCode: 409, statusMessage: 'A finished letter cannot be changed' })
  }
  return row
}

export function letterInputOf(row: LetterRow): LetterInput {
  return {
    recipient: row.recipient,
    language: row.language,
    format: row.format,
    windowSide: row.window_side,
    date: row.letter_date,
    subject: row.subject,
    body: row.body,
    closing: row.closing
  }
}
