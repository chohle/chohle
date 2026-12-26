import { randomUUID } from 'node:crypto'

interface Body {
  subject?: string
  to?: string
  body_html?: string
  // Optional signature to render in the email's signature slot.
  signature_id?: number
}

interface SenderRow {
  email: string | null
  name: string
  phone: string | null
  website: string | null
  mwst: string | null
  logo_path: string | null
}
interface ProjectRow {
  id: number
  customer_id: number | null
}
interface CustomerRow {
  email: string | null
}

// The branded shell, plaintext fallback, and footer come from the shared
// template (server/utils/emailTemplate.ts), auto-imported.

const MAX_RECIPIENTS = 10
// "a@b.ch" or "Name <a@b.ch>".
const RECIPIENT =
  /^(?:[^<>@,;]{0,100}<[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+>|[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+)$/

export default defineEventHandler(async (event) => {
  await requireUserSession(event)
  const id = requireIdParam(event)

  const body = await readObjectBody<Body>(event)
  const subject = (body.subject ?? '').trim()
  const html = (body.body_html ?? '').trim()
  if (!subject || !html) {
    throw createError({ statusCode: 400, statusMessage: 'subject and body required' })
  }

  const db = useDb()
  const project = db.prepare(`SELECT id, customer_id FROM projects WHERE id = ?`).get(id) as
    ProjectRow | undefined
  if (!project) throw createError({ statusCode: 404, statusMessage: 'project not found' })

  // Resolve the recipient: explicit body.to wins, otherwise pull from the
  // linked customer record so the UI can default-fill the field.
  let to = (body.to ?? '').trim()
  if (!to && project.customer_id) {
    const c = db.prepare(`SELECT email FROM customers WHERE id = ?`).get(project.customer_id) as
      CustomerRow | undefined
    if (c?.email) to = c.email
  }
  if (!to) {
    throw createError({ statusCode: 400, statusMessage: 'recipient address required' })
  }
  // Mail goes out in the company's name: to real addresses, and to a few.
  const recipients = to
    .split(/[,;]/)
    .map((r) => r.trim())
    .filter(Boolean)
  if (
    recipients.length > MAX_RECIPIENTS ||
    recipients.some((r) => r.length > 320 || !RECIPIENT.test(r))
  ) {
    throw createError({ statusCode: 400, statusMessage: 'invalid recipient address' })
  }
  to = recipients.join(', ')

  const sender = db
    .prepare(`SELECT email, name, phone, website, mwst, logo_path FROM sender WHERE id = 1`)
    .get() as SenderRow | undefined
  if (!sender?.email) {
    throw createError({
      statusCode: 400,
      statusMessage: 'configure a sender email in Billing first'
    })
  }

  // Pass the address object form so nodemailer encodes display names with
  // special characters (quotes, commas, non-ASCII) into a valid RFC 5322 header.
  const from = sender.name ? { name: sender.name, address: sender.email } : sender.email
  // Send the body wrapped in the shared branded shell; the raw `html` is what we
  // store on the conversation row (the thread UI shouldn't show email chrome).
  // Render the chosen signature into the template's signature slot (kept out of
  // the stored body so the conversation thread shows just the message).
  const signatureHtml = resolveSignatureHtml(db, body.signature_id)
  const { html: brandedHtml, text } = await buildBrandedEmail(sender, html, { signatureHtml })

  // Generate our own RFC 5322 Message-ID and hand it to nodemailer rather than
  // trusting the one it/the SMTP server reports back: relays (Gmail, Outlook)
  // sometimes rewrite an auto-generated id, which would break threading when
  // the reply's In-Reply-To / References point at the id the recipient saw.
  // Setting it explicitly keeps it stable and known to us.
  const domain = sender.email.split('@')[1] || 'chohle.local'
  const messageIdHeader = `<chohle-${randomUUID()}@${domain}>`
  await getMailer().sendMail({
    from,
    to,
    subject,
    html: brandedHtml,
    text,
    messageId: messageIdHeader
  })
  const messageId = messageIdHeader.replace(/^<|>$/g, '')

  const info = db
    .prepare(
      `INSERT INTO project_emails (project_id, direction, from_address, to_address, subject, body_html, body_text, message_id)
     VALUES (?, 'outbound', ?, ?, ?, ?, ?, ?)`
    )
    .run(id, sender.email, to, subject, html, text, messageId)

  return { id: info.lastInsertRowid }
})
