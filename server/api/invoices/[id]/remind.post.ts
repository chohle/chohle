// Sends an overdue payment reminder (Mahnung) for an invoice.
//
// Auto-picks the next level (1 / 2 / 3) based on how many reminders
// were already sent, unless the caller overrides via body.level. Same
// email send pipeline as /send.post (PDF attachment, sender footer),
// but uses the level-specific subject + body template from sender.
// Logs to invoice_reminders so eligibility + history can be derived.
//
// Caller can request a `previewOnly` render to get the rendered
// subject + body without sending; used by the Mahnungen page modal.

import { prepareReminder, renderTemplate } from '~~/server/utils/reminders'

// HTML shell, plaintext, and the contact footer come from the shared branded
// template (server/utils/emailTemplate.ts), auto-imported, so every outbound
// email looks identical.

interface Body {
  level?: number
  previewOnly?: boolean
}

export default defineEventHandler(async (event) => {
  await requireUserSession(event)

  const id = requireIdParam(event)

  const body: Body = (await readBody<Body>(event).catch(() => ({}) as Body)) ?? {}
  const previewOnly = body.previewOnly === true

  const db = useDb()
  const {
    level: chosen,
    template,
    context,
    customerEmail,
    sender
  } = prepareReminder(db, id, body.level)
  if (!customerEmail) {
    throw createError({ statusCode: 422, statusMessage: 'Customer has no email address' })
  }

  // Same-day dedupe: if a reminder for this invoice + level was already
  // logged today, refuse so a double-click or page reload can't fire a
  // second email. SQLite's date() strips the time portion.
  if (!previewOnly) {
    const dupe = db
      .prepare(
        `SELECT 1 FROM invoice_reminders
         WHERE invoice_id = ? AND level = ? AND date(sent_at) = date('now')
         LIMIT 1`
      )
      .get(id, chosen)
    if (dupe) {
      throw createError({
        statusCode: 409,
        statusMessage: 'A reminder at this level was already sent today'
      })
    }
  }

  const subject = renderTemplate(template.subject, context)
  const renderedBody = renderTemplate(template.body, context, { html: true })

  if (previewOnly) {
    return {
      ok: true,
      level: chosen,
      subject,
      body: renderedBody,
      daysOverdue: context.daysOverdue
    }
  }

  const pdf = await generateInvoicePdf(id)
  const from = senderFromAddress(sender)
  const { html, text } = await buildBrandedEmail(sender, renderedBody)
  await getMailer().sendMail({
    from,
    to: customerEmail,
    subject,
    text,
    html,
    attachments: [
      {
        filename: `${context.invoiceNumber || 'invoice'}.pdf`,
        content: pdf,
        contentType: 'application/pdf'
      }
    ]
  })

  const info = db
    .prepare(`INSERT INTO invoice_reminders (invoice_id, level, subject, body) VALUES (?, ?, ?, ?)`)
    .run(id, chosen, subject, renderedBody)

  return {
    ok: true,
    level: chosen,
    reminderId: Number(info.lastInsertRowid),
    sentAt: new Date().toISOString()
  }
})
