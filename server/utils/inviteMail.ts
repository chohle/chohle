// The invitation email: a link on which the invited person chooses their own
// password. The link of a new invitation is also returned to the admin, who
// can pass it on by hand when no mail server is set up.
import type { User } from './users'

function esc(text: string): string {
  return text.replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!
  )
}

/**
 * The absolute invitation link. The configured public address wins; without
 * one (NUXT_SITE_URL and DOMAIN unset) the address the admin is using right
 * now is the best there is.
 */
export function inviteLink(token: string, requestOrigin: string): string {
  const base = String(useRuntimeConfig().siteUrl || requestOrigin).replace(/\/+$/, '')
  return `${base}/invite/${token}`
}

/**
 * Hand an invitation over: by email where that works, and as a link back to
 * the admin, who can pass it on without a working mail server.
 *
 * The link of an account that is already in use sets a new password for it.
 * It goes to that person's own address only; the admin sees it when the mail
 * could not be sent, and `shown` tells the caller to note that in the history.
 */
export async function deliverInvite(
  user: User,
  token: string,
  requestOrigin: string
): Promise<{ user: User; link: string; mailed: boolean; shown: boolean }> {
  let mailed = true
  try {
    await sendInviteMail(user, token, requestOrigin)
  } catch {
    mailed = false
  }
  const shown = user.status !== 'active' || !mailed
  return { user, link: shown ? inviteLink(token, requestOrigin) : '', mailed, shown }
}

async function sendInviteMail(user: User, token: string, requestOrigin: string): Promise<void> {
  const sender = useDb()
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
  const link = inviteLink(token, requestOrigin)
  const body =
    `<p>Hello ${esc(user.name)},</p>` +
    `<p>You have been invited to work in the chohle workspace of ${esc(company)}. ` +
    `Choose your password to get started:</p>` +
    `<p><a href="${esc(link)}">${esc(link)}</a></p>` +
    `<p>The link is valid for 7 days. Your login name is ${esc(user.username)}.</p>`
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
    to: user.email,
    subject: `Your access to ${company} on chohle`,
    text,
    html
  })
}
