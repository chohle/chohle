import { isIBANValid } from 'swissqrbill/utils'

// HTML shell, plaintext, and the contact footer all come from the shared
// branded template (server/utils/emailTemplate.ts) so every outbound email
// looks identical. buildBrandedEmail is auto-imported.

export default defineEventHandler(async (event) => {
  await requireUserSession(event)

  const id = requireIdParam(event)

  const { subject, message, signature_id } = await readObjectBody(event)
  if (!subject?.trim() || !message?.trim()) {
    throw createError({ statusCode: 400, statusMessage: 'Subject and message are required' })
  }

  const db = useDb()
  const invoice = db
    .prepare('SELECT id, customer_id, number, status FROM invoices WHERE id = ?')
    .get(id) as { customer_id: number; number: string; status: string } | undefined
  if (!invoice) throw createError({ statusCode: 404, statusMessage: 'Invoice not found' })

  // Refuse to send a paid invoice: the status reset below would silently wipe
  // paid_at and the frozen total_rappen snapshot. Unmark it as paid first
  // (edit the invoice) if a re-send is really intended.
  if (invoice.status === 'paid') {
    throw createError({ statusCode: 409, statusMessage: 'Invoice is already paid' })
  }

  const customer = db
    .prepare('SELECT name, email FROM customers WHERE id = ?')
    .get(invoice.customer_id) as { name: string; email: string | null } | undefined
  if (!customer?.email) {
    throw createError({ statusCode: 422, statusMessage: 'Customer has no email address' })
  }

  const sender = db
    .prepare(
      'SELECT name, email, phone, website, mwst, logo_path, iban, street, zip, city FROM sender WHERE id = 1'
    )
    .get() as
    | {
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
      }
    | undefined
  const iban = (sender?.iban ?? '').replace(/\s/g, '')
  if (!sender || !isIBANValid(iban)) {
    throw createError({
      statusCode: 422,
      statusMessage: 'Set a valid IBAN in Billing to send the invoice'
    })
  }
  if (!sender.name || !sender.street || !sender.zip || !sender.city) {
    throw createError({ statusCode: 422, statusMessage: 'Complete your sender address in Billing' })
  }

  const pdf = await generateInvoicePdf(id)

  const from = senderFromAddress(sender)
  const signatureHtml = resolveSignatureHtml(db, signature_id)
  const { html, text } = await buildBrandedEmail(sender, message, { signatureHtml })
  await getMailer().sendMail({
    from,
    to: customer.email,
    subject,
    text,
    html,
    attachments: [
      {
        filename: `${invoice.number || 'invoice'}.pdf`,
        content: pdf,
        contentType: 'application/pdf'
      }
    ]
  })

  // Sending takes a moment: an invoice marked paid meanwhile stays paid.
  db.prepare("UPDATE invoices SET status = 'sent' WHERE id = ? AND status != 'paid'").run(id)
  return { ok: true }
})
