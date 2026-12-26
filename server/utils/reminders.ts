// Mahnungen / overdue reminder helpers shared by the send endpoint
// (POST /api/invoices/[id]/remind), the reminder letter
// (POST /api/invoices/[id]/remind/letter) and the eligibility list
// (GET /api/reminders).

import type { Database } from 'better-sqlite3'
import { isIBANValid } from 'swissqrbill/utils'
import { computeInvoiceTotals } from '../../shared/utils/invoice'
import { letterRecipient } from '../../shared/utils/letter'
import { businessDay } from './businessDay'
import { htmlToText } from './emailTemplate'
import { letterClosing } from './letter'

export type ReminderLevel = 1 | 2 | 3

export interface SenderReminderConfig {
  reminder1_wait_days: number
  reminder1_subject: string
  reminder1_body: string
  reminder2_wait_days: number
  reminder2_subject: string
  reminder2_body: string
  reminder3_wait_days: number
  reminder3_subject: string
  reminder3_body: string
}

export function templateFor(
  level: ReminderLevel,
  cfg: SenderReminderConfig
): { subject: string; body: string; waitDays: number } {
  if (level === 1) {
    return {
      subject: cfg.reminder1_subject,
      body: cfg.reminder1_body,
      waitDays: cfg.reminder1_wait_days
    }
  }
  if (level === 2) {
    return {
      subject: cfg.reminder2_subject,
      body: cfg.reminder2_body,
      waitDays: cfg.reminder2_wait_days
    }
  }
  return {
    subject: cfg.reminder3_subject,
    body: cfg.reminder3_body,
    waitDays: cfg.reminder3_wait_days
  }
}

// Pick the next level for an invoice based on how many reminders we've
// already sent. Caps at 3 (Letzte Mahnung); after that the user has to
// escalate offline. Returns null if already at level 3.
export function nextLevel(sentCount: number): ReminderLevel | null {
  if (sentCount >= 3) return null
  return (sentCount + 1) as ReminderLevel
}

export interface ReminderContext {
  customerName: string
  invoiceNumber: string
  amountChf: string
  issuedDate: string
  dueDate: string
  daysOverdue: number
  senderName: string
}

function dateFmt(iso: string): string {
  const [y, m, d] = iso.split('-')
  return d ? `${d}.${m}.${y}` : iso
}

// Fills the placeholder slots in a reminder template. Same placeholder
// set as the existing email_template ({customer}, {number}, {sender})
// plus the reminder-specific ones ({amount}, {issued}, {due},
// {days_overdue}).
// Pass `html: true` for the body, which is sent as HTML: stored values such as
// a customer name are then escaped instead of being read as markup.
export function renderTemplate(
  text: string,
  ctx: ReminderContext,
  opts: { html?: boolean } = {}
): string {
  const v = (s: string) =>
    opts.html
      ? s
          .replaceAll('&', '&amp;')
          .replaceAll('<', '&lt;')
          .replaceAll('>', '&gt;')
          .replaceAll('"', '&quot;')
      : s
  // Callbacks, not strings: a value such as "Shop $&" would otherwise be read
  // as a replacement pattern.
  return text
    .replaceAll('{customer}', () => v(ctx.customerName))
    .replaceAll('{number}', () => v(ctx.invoiceNumber))
    .replaceAll('{amount}', () => v(ctx.amountChf))
    .replaceAll('{issued}', () => v(dateFmt(ctx.issuedDate)))
    .replaceAll('{due}', () => v(dateFmt(ctx.dueDate)))
    .replaceAll('{days_overdue}', () => String(ctx.daysOverdue))
    .replaceAll('{sender}', () => v(ctx.senderName))
}

// Whole calendar days between two YYYY-MM-DD dates (today minus due).
// Negative if due is in the future. Uses UTC to avoid DST edge cases.
export function daysBetween(from: string, to: string): number {
  const a = Date.UTC(
    Number(from.slice(0, 4)),
    Number(from.slice(5, 7)) - 1,
    Number(from.slice(8, 10))
  )
  const b = Date.UTC(Number(to.slice(0, 4)), Number(to.slice(5, 7)) - 1, Number(to.slice(8, 10)))
  return Math.floor((b - a) / (24 * 60 * 60 * 1000))
}

// True if the invoice is eligible for the given reminder level today.
// Level 1: due date + reminder1_wait_days days <= today.
// Level 2/3: previous reminder's sent_at + reminderN_wait_days <= today.
export function isLevelDue(
  level: ReminderLevel,
  dueDate: string,
  lastReminderAt: string | null,
  cfg: SenderReminderConfig,
  today: string
): boolean {
  const waitDays =
    level === 1
      ? cfg.reminder1_wait_days
      : level === 2
        ? cfg.reminder2_wait_days
        : cfg.reminder3_wait_days
  if (level === 1) {
    return daysBetween(dueDate, today) >= waitDays
  }
  if (!lastReminderAt) return false
  return daysBetween(lastReminderAt.slice(0, 10), today) >= waitDays
}

// Counts existing reminders for an invoice + returns the most recent
// sent_at (or null). One round trip both for eligibility checks and
// for the next-level decision.
export function reminderState(
  db: Database,
  invoiceId: number
): { count: number; lastSentAt: string | null } {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS n, MAX(sent_at) AS last
       FROM invoice_reminders WHERE invoice_id = ?`
    )
    .get(invoiceId) as { n: number; last: string | null }
  return { count: row.n, lastSentAt: row.last }
}

function chf(rappen: number): string {
  return (rappen / 100).toLocaleString('de-CH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })
}

/**
 * What an invoice comes to. total_rappen is only filled once it is paid
 * (/send.post.ts sets it to NULL on send); until then its lines are added up.
 */
export function invoiceTotalRappen(
  db: Database,
  invoiceId: number,
  invoice: { total_rappen: number | null; legacy_round5: number },
  vatRegistered: boolean
): number {
  if (invoice.total_rappen != null) return invoice.total_rappen
  const lines = db
    .prepare(
      `SELECT quantity, unit_price_rappen, discount_percent, mwst_percent
       FROM invoice_items WHERE invoice_id = ?`
    )
    .all(invoiceId) as Array<{
    quantity: number
    unit_price_rappen: number
    discount_percent: number
    mwst_percent: number
  }>
  return computeInvoiceTotals(
    lines.map((l) => ({
      quantity: l.quantity,
      unitPriceRappen: l.unit_price_rappen,
      discountPercent: l.discount_percent,
      mwstPercent: l.mwst_percent
    })),
    vatRegistered,
    !!invoice.legacy_round5
  ).totalRappen
}

type ReminderSender = {
  name: string
  email: string | null
  phone: string | null
  website: string | null
  mwst: string | null
  logo_path: string | null
  iban: string | null
  street: string | null
  zip: string | null
  city: string | null
  vat_registered: number
} & SenderReminderConfig

export interface PreparedReminder {
  level: ReminderLevel
  template: { subject: string; body: string }
  context: ReminderContext
  customerId: number
  customerEmail: string | null
  sender: ReminderSender
}

/**
 * Checks that an invoice can be reminded and gathers what the reminder says,
 * whichever way it goes out. Without a level the next one is taken; we
 * intentionally do NOT call isLevelDue here: an explicit level is a documented
 * escalate/resend escape hatch, and the UI only offers eligible invoices.
 */
export function prepareReminder(
  db: Database,
  invoiceId: number,
  level?: unknown
): PreparedReminder {
  const refuse = (statusMessage: string) => createError({ statusCode: 422, statusMessage })

  const invoice = db
    .prepare(
      `SELECT customer_id, number, issue_date, due_date, status, total_rappen, legacy_round5
       FROM invoices WHERE id = ?`
    )
    .get(invoiceId) as
    | {
        customer_id: number
        number: string
        issue_date: string
        due_date: string
        status: string
        total_rappen: number | null
        legacy_round5: number
      }
    | undefined
  if (!invoice) throw createError({ statusCode: 404, statusMessage: 'Invoice not found' })
  if (invoice.status === 'paid') throw refuse('Invoice is already paid')
  if (invoice.status !== 'sent') throw refuse('Send the invoice first before sending a reminder')
  if (!invoice.due_date) throw refuse('Invoice has no due date')

  const daysOverdue = daysBetween(invoice.due_date, businessDay())
  if (daysOverdue <= 0) throw refuse('Invoice is not yet overdue')

  const customer = db
    .prepare('SELECT name, email FROM customers WHERE id = ?')
    .get(invoice.customer_id) as { name: string; email: string | null } | undefined
  if (!customer) throw refuse('Invoice has no customer')

  const sender = db
    .prepare(
      `SELECT name, email, phone, website, mwst, logo_path, iban, street, zip, city, vat_registered,
              reminder1_wait_days, reminder1_subject, reminder1_body,
              reminder2_wait_days, reminder2_subject, reminder2_body,
              reminder3_wait_days, reminder3_subject, reminder3_body
       FROM sender WHERE id = 1`
    )
    .get() as ReminderSender | undefined
  if (!sender || !isIBANValid((sender.iban ?? '').replace(/\s/g, ''))) {
    throw refuse('Set a valid IBAN in Billing to send a reminder')
  }
  if (!sender.name || !sender.street || !sender.zip || !sender.city) {
    throw refuse('Complete your sender address in Billing')
  }

  const chosen =
    level === 1 || level === 2 || level === 3
      ? level
      : nextLevel(reminderState(db, invoiceId).count)
  if (chosen === null) throw refuse('All three reminder levels have already been sent')

  const totalRappen = invoiceTotalRappen(db, invoiceId, invoice, !!sender.vat_registered)
  return {
    level: chosen,
    template: templateFor(chosen, sender),
    context: {
      customerName: customer.name,
      invoiceNumber: invoice.number,
      amountChf: chf(totalRappen),
      issuedDate: invoice.issue_date,
      dueDate: invoice.due_date,
      daysOverdue,
      senderName: sender.name
    },
    customerId: invoice.customer_id,
    customerEmail: customer.email,
    sender
  }
}

/**
 * A reminder template, written as HTML for email, as the text of a letter. The
 * letter prints its closing and the sender's name itself, so a sign-off at the
 * end of the template becomes the closing instead of appearing twice.
 */
export function reminderLetterText(
  template: { subject: string; body: string },
  context: ReminderContext,
  defaultClosing: string
): { subject: string; body: string; closing: string } {
  const lines = htmlToText(
    template.body.replace(/<\/p>/gi, '</p>\n').replace(/<li\b[^<>]*>/gi, '- ')
  )
    .split('\n')
    .map((l) => l.trim())
  const dropBlank = () => {
    while (lines.length && !lines[lines.length - 1]) lines.pop()
  }

  let closing = defaultClosing
  dropBlank()
  // "Freundliche Grüsse", not the last sentence of the reminder.
  const isClosing = (line: string) =>
    !!line && line.length <= 60 && !/[.!?:]$/.test(line) && !line.includes('{')
  const last = lines[lines.length - 1] ?? ''
  if (last === '{sender}') {
    lines.pop()
    dropBlank()
    if (isClosing(lines[lines.length - 1] ?? '')) {
      closing = lines.pop()!
      dropBlank()
    }
  } else if (last.endsWith('{sender}')) {
    // The name on the same line: "Freundliche Grüsse {sender}".
    const before = last.slice(0, -'{sender}'.length).trim()
    if (isClosing(before)) {
      closing = before
      lines.pop()
      dropBlank()
    }
  }
  return {
    subject: renderTemplate(template.subject, context).trim().slice(0, 200),
    body: renderTemplate(lines.join('\n'), context),
    closing
  }
}

/**
 * What a reminder letter says about its invoice, to notice when that changes.
 * Null when the invoice is not open: nothing is owed on it.
 */
export function invoiceFacts(db: Database, invoiceId: number | null): string | null {
  const invoice = db
    .prepare(
      `SELECT number, issue_date, due_date, total_rappen, legacy_round5
       FROM invoices WHERE id = ? AND status = 'sent'`
    )
    .get(invoiceId) as
    | {
        number: string
        issue_date: string
        due_date: string
        total_rappen: number | null
        legacy_round5: number
      }
    | undefined
  if (!invoiceId || !invoice) return null
  const sender = db.prepare('SELECT vat_registered FROM sender WHERE id = 1').get() as
    { vat_registered: number } | undefined
  const total = invoiceTotalRappen(db, invoiceId, invoice, !!sender?.vat_registered)
  return JSON.stringify([invoice.number, invoice.issue_date, invoice.due_date, total])
}

/**
 * Starts the next reminder of an invoice as a draft letter and returns its id.
 * One that was started earlier is opened again, with what was written in it.
 */
export function startReminderLetter(
  db: Database,
  invoiceId: number,
  userId: number | null
): number {
  const { level, template, context, customerId } = prepareReminder(db, invoiceId)

  const open = db
    .prepare(
      "SELECT id FROM letters WHERE invoice_id = ? AND reminder_level = ? AND status = 'draft'"
    )
    .get(invoiceId, level) as { id: number } | undefined
  if (open) return open.id

  const customer = db
    .prepare(
      'SELECT name, contact_person, street, zip, city, country, language FROM customers WHERE id = ?'
    )
    .get(customerId) as Record<string, string | null>
  const language = customer.language || 'de'
  const text = reminderLetterText(template, context, letterClosing(language))
  const { lastInsertRowid } = db
    .prepare(
      `INSERT INTO letters (customer_id, recipient, language, letter_date, subject, body, closing,
                            created_by, invoice_id, reminder_level, reminder_invoice)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      customerId,
      letterRecipient(customer),
      language,
      businessDay(),
      text.subject,
      text.body,
      text.closing,
      userId,
      invoiceId,
      level,
      invoiceFacts(db, invoiceId)
    )
  return Number(lastInsertRowid)
}

/**
 * Records a reminder that goes out as a letter. Time may have passed since the
 * draft was started, so the invoice is checked again: a paid one is not
 * reminded, the letter and the invoice behind it must say the same, and a level
 * that went out in the meantime is not sent twice.
 */
export function recordReminderLetter(
  db: Database,
  letter: {
    invoice_id: number | null
    reminder_level: ReminderLevel
    reminder_invoice: string | null
    subject: string
    body: string
  }
) {
  if (!letter.invoice_id) {
    throw createError({
      statusCode: 409,
      statusMessage: 'The invoice of this reminder no longer exists'
    })
  }
  prepareReminder(db, letter.invoice_id, letter.reminder_level)
  if (invoiceFacts(db, letter.invoice_id) !== letter.reminder_invoice) {
    throw createError({
      statusCode: 409,
      statusMessage:
        'The invoice changed since this letter was started. Delete the draft and start it again.'
    })
  }
  if (nextLevel(reminderState(db, letter.invoice_id).count) !== letter.reminder_level) {
    throw createError({
      statusCode: 409,
      statusMessage: 'A reminder at this level was already sent'
    })
  }
  db.prepare(
    'INSERT INTO invoice_reminders (invoice_id, level, subject, body) VALUES (?, ?, ?, ?)'
  ).run(letter.invoice_id, letter.reminder_level, letter.subject, letter.body)
}
