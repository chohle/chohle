// "Your account was used from a new device." Sent to the account's own
// address; an admin created on the command line has none, so theirs goes to
// the company address in the business profile.
import type { Database } from 'better-sqlite3'

function esc(text: string): string {
  return text.replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!
  )
}

/** Where the notice for this account goes; empty when there is nowhere. */
export function noticeAddress(db: Database, user: { id: number; role: string }): string {
  const own = (
    db.prepare('SELECT email FROM users WHERE id = ?').get(user.id) as { email: string } | undefined
  )?.email
  if (own) return own
  if (user.role !== 'admin') return ''
  return (
    (
      db.prepare('SELECT email FROM sender WHERE id = 1').get() as
        { email: string | null } | undefined
    )?.email ?? ''
  )
}

export async function sendNewDeviceMail(
  db: Database,
  user: { id: number; username: string; name: string; role: string },
  where: { device: string; ip: string }
): Promise<boolean> {
  const to = noticeAddress(db, user)
  if (!to) return false
  const sender = db
    .prepare('SELECT name, email, phone, website, mwst, logo_path FROM sender WHERE id = 1')
    .get() as
    | {
        name: string
        email: string | null
        phone: string | null
        website: string | null
        mwst: string | null
        logo_path: string | null
      }
    | undefined
  const company = sender?.name || 'chohle'
  const when = new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC'
  const body =
    `<p>Hello ${esc(user.name || user.username)},</p>` +
    `<p>Your chohle account <strong>${esc(user.username)}</strong> was just signed in to from a device it has not been used on before:</p>` +
    `<p>${esc(where.device)}<br>Address: ${esc(where.ip)}<br>Time: ${esc(when)}</p>` +
    `<p>If this was you, there is nothing to do.</p>` +
    `<p>If it was not: sign in, change your password under Profile and choose "Sign out everywhere else" there. Then set up two-factor sign-in.</p>`
  const { html, text } = await buildBrandedEmail(
    sender ?? {
      name: company,
      email: null,
      phone: null,
      website: null,
      mwst: null,
      logo_path: null
    },
    body
  )
  await getMailer().sendMail({
    from: senderFromAddress({ name: company, email: sender?.email ?? null }),
    to,
    subject: `New sign-in to your chohle account`,
    text,
    html
  })
  return true
}
