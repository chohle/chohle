import type { Database } from 'better-sqlite3'
import type { H3Event } from 'h3'
import type { ReminderLevel } from './reminders'
import { readImageUpload } from './uploads'
import { renderLetterPdf } from './letterPdf'
import { appendInvoice, loadInvoiceForPdf } from './invoicePdf'

export interface LetterInput {
  recipient: string
  language: string
  format: 'c5' | 'c4'
  windowSide: 'left' | 'right'
  date: string
  subject: string
  body: string
  closing: string
  /** Print the signature of the business profile under the closing. */
  signature: boolean
}

const LANGUAGES = ['de', 'fr', 'it', 'en']

const CLOSING: Record<string, string> = {
  de: 'Freundliche Grüsse',
  fr: 'Meilleures salutations',
  it: 'Cordiali saluti',
  en: 'Kind regards'
}

/** The usual closing in the customer's language; it can be changed in the editor. */
export function letterClosing(language: string): string {
  return CLOSING[language] ?? CLOSING.de!
}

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
    closing: text(body?.closing, 200, 'closing'),
    signature: body?.signature === true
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

// Fonts in server/assets/fonts, all under the SIL Open Font License.
const fonts = new Map<string, Promise<{ regular: Buffer; bold: Buffer }>>()
function embeddedFont(family: string) {
  const read = async (name: string) => {
    const data = await useStorage('assets:server').getItemRaw(`fonts/${name}`)
    if (!data) throw new Error(`Font ${name} is missing from the build`)
    return Buffer.from(data as Uint8Array)
  }
  let font = fonts.get(family)
  if (!font) {
    font = Promise.all([read(`${family}-Regular.ttf`), read(`${family}-Bold.ttf`)]).then(
      ([regular, bold]) => ({ regular: regular!, bold: bold! })
    )
    fonts.set(family, font)
  }
  return font
}

/**
 * The PDF of a letter with the sender and logo as they are now. A reminder
 * carries the invoice with its QR-bill behind the letter.
 */
export async function letterPdf(
  db: Database,
  letter: LetterInput,
  invoiceId?: number | null
): Promise<Buffer> {
  const sender = (db.prepare('SELECT * FROM sender WHERE id = 1').get() ?? {}) as Record<
    string,
    string | null
  >
  const invoice = invoiceId ? await loadInvoiceForPdf(db, invoiceId) : null
  const invoiceFont = invoice ? await embeddedFont('LiberationSans') : null
  const input = {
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
    logo: await readImageUpload(sender.logo_path),
    signatureImage: letter.signature ? await readImageUpload(sender.signature_path) : null,
    // The typeface of the app.
    fonts: await embeddedFont('Geist')
  }
  if (!invoice || !invoiceFont) return renderLetterPdf(input)
  return renderLetterPdf(input, (pdf) => {
    pdf.registerFont('Liberation Sans', invoiceFont.regular)
    pdf.registerFont('Liberation Sans-Bold', invoiceFont.bold)
    appendInvoice(pdf, invoice, 'Liberation Sans')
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
  signature: number
  status: 'draft' | 'final'
  finalized_at: string | null
  created_by: number | null
  created_at: string
  post_status: string | null
  post_postage: string | null
  post_sent_at: string | null
  post_error: string | null
  post_unclear: number
  invoice_id: number | null
  reminder_level: ReminderLevel | null
  reminder_invoice: string | null
}

/**
 * SQL for "nobody knows whether ePost has this letter": the handover ended
 * without an answer, or it was started and never finished (the server stopped
 * in between). A handover still running is given five minutes first.
 */
export const POST_UNCLEAR = `post_delivery_id IS NULL AND (
  post_status = 'UNKNOWN'
  OR (post_status = 'SENDING' AND post_sent_at < datetime('now', '-5 minutes'))
)`

const COLUMNS = `id, customer_id, recipient, language, format, window_side, letter_date, subject, body, closing, signature, status, finalized_at, created_by, created_at, post_status, post_postage, post_sent_at, post_error, invoice_id, reminder_level, reminder_invoice, (${POST_UNCLEAR}) AS post_unclear`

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

/** The stored name of the signature picture, if the business profile has one. */
export function signaturePath(db: Database): string | null {
  return (
    (
      db.prepare('SELECT signature_path FROM sender WHERE id = 1').get() as
        { signature_path: string | null } | undefined
    )?.signature_path ?? null
  )
}

/**
 * Other letters that say the same to the same recipient: a letter written or
 * sent twice by mistake. The newest first.
 */
export function sameLetters(
  db: Database,
  row: Pick<LetterRow, 'id' | 'recipient' | 'subject' | 'body'>
): Array<{ id: number; letter_date: string; status: 'draft' | 'final' }> {
  if (!row.body.trim() || !row.recipient.trim()) return []
  return db
    .prepare(
      `SELECT id, letter_date, status FROM letters
        WHERE id != ? AND recipient = ? AND subject = ? AND body = ?
        ORDER BY id DESC LIMIT 3`
    )
    .all(row.id, row.recipient, row.subject, row.body) as Array<{
    id: number
    letter_date: string
    status: 'draft' | 'final'
  }>
}

/**
 * Deletes a letter. A draft simply goes. A finished letter is the record of
 * what was sent, so only one that ePost does not have can go, and a reminder
 * takes its level back from the invoice: the next reminder is then the same
 * level again. Returns what the caller needs to say in the history.
 */
export function deleteLetter(db: Database, row: LetterRow): { levelTakenBack: boolean } {
  if (row.status === 'final' && row.post_status && row.post_status !== 'ERROR') {
    throw createError({
      statusCode: 409,
      statusMessage: 'This letter was handed to ePost and stays as the record of it'
    })
  }
  return db.transaction(() => {
    let levelTakenBack = false
    if (row.status === 'final' && row.reminder_level && row.invoice_id) {
      const last = db
        .prepare('SELECT id, level FROM invoice_reminders WHERE invoice_id = ? ORDER BY id DESC')
        .get(row.invoice_id) as { id: number; level: number } | undefined
      if (last && last.level > row.reminder_level) {
        throw createError({
          statusCode: 409,
          statusMessage: 'A later reminder was sent after this one. Delete that one first.'
        })
      }
      if (last && last.level === row.reminder_level) {
        db.prepare('DELETE FROM invoice_reminders WHERE id = ?').run(last.id)
        levelTakenBack = true
      }
    }
    db.prepare('DELETE FROM letters WHERE id = ?').run(row.id)
    return { levelTakenBack }
  })()
}

/**
 * A draft the caller may work on. A payment reminder is dunning, which is the
 * admin's, and the permission list cannot tell it from other letters.
 */
export async function requireEditableDraft(
  event: H3Event,
  db: Database,
  id: number
): Promise<LetterRow> {
  const row = requireDraft(db, id)
  if (row.reminder_level) await requireAdmin(event)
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
    closing: row.closing,
    signature: !!row.signature
  }
}
