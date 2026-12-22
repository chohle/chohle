// Sessions are stateless sealed cookies, so nothing server-side could revoke
// one. Each session therefore carries a fingerprint of the password hash it
// was created under; once the password changes, older cookies are dropped
// here and the request continues unauthenticated. The same happens when the
// account is disabled or removed, or company mode is off for a member.
import type { H3Event } from 'h3'
import { passwordVersion } from '~~/server/utils/sessionVersion'
import { sessionUserOf } from '~~/server/utils/sessionUser'
import { twoFactorRequired } from '~~/server/utils/twoFactor'
import { openSession } from '~~/server/utils/sessions'
import { maySignIn } from '~~/server/utils/users'
import type { Role } from '~~/shared/permissions'

const FIELDS = 'id, username, name, role, status, locale, password_hash, totp_enabled'
interface StoredUser {
  id: number
  username: string
  name: string
  role: Role
  status: 'invited' | 'active' | 'disabled'
  locale: string
  password_hash: string
  totp_enabled: number
}

// Loading a session for a request that carries none would hand every
// anonymous visitor a fresh cookie, so look first: in exactly the two places
// the session loader reads from, with the same cookie parser it uses.
function sessionName(event: H3Event): string {
  return String(useRuntimeConfig(event).session?.name || 'nuxt-auth-session')
}

function carriesSession(event: H3Event): boolean {
  const name = sessionName(event)
  return !!getCookie(event, name) || !!getHeader(event, `x-${name.toLowerCase()}-session`)
}

// Clearing the session only tells the browser to drop its cookie. The rejected
// token is also taken off this request, so a handler that loads the session
// again finds nothing to unseal.
function stripSession(event: H3Event) {
  const name = sessionName(event)
  const headers = event.node.req.headers
  delete headers[`x-${name.toLowerCase()}-session`]
  if (!headers.cookie) return
  const kept = headers.cookie.split(';').filter((part) => part.split('=')[0]!.trim() !== name)
  if (kept.length) headers.cookie = kept.join(';')
  else delete headers.cookie
}

export default defineEventHandler(async (event) => {
  // The demo signs every visitor in as a guest with no owner password.
  if (isDemo()) return
  const path = event.path || ''
  if (path.startsWith('/_nuxt/') || path.startsWith('/__nuxt')) return
  if (!carriesSession(event)) return

  const session = await getUserSession(event)
  if (!session?.user) return

  // Sessions from before user accounts existed carry no id; they belong to
  // the former owner and are found by name.
  const claimed = session.user as { id?: number; username?: string }
  const db = useDb()
  const user = (
    claimed.id
      ? db.prepare(`SELECT ${FIELDS} FROM users WHERE id = ?`).get(claimed.id)
      : db.prepare(`SELECT ${FIELDS} FROM users WHERE username = ?`).get(claimed.username ?? '')
  ) as StoredUser | undefined
  // The cookie must also belong to a session that is still open: signing out,
  // "sign out everywhere" and a changed password close it on the server, so a
  // copied cookie stops working with them.
  const open =
    user &&
    claimed.username === user.username &&
    session.pwv === passwordVersion(user.password_hash) &&
    maySignIn(user)
      ? openSession(db, user.id, (session.secure as { sid?: unknown } | undefined)?.sid)
      : undefined
  if (!user || !open) {
    await clearUserSession(event)
    stripSession(event)
    return
  }

  // What the request may do is decided from the database row, so a changed
  // role takes effect at once. The cookie is brought up to date for the UI.
  // Where two-factor is mandatory, an account without it can do nothing but
  // set it up (enforced in 03.permissions).
  const needs2fa = !user.totp_enabled && twoFactorRequired(db)
  event.context.user = { id: user.id, username: user.username, role: user.role, needs2fa }
  event.context.sessionId = open.id
  const fresh = { ...sessionUserOf(user), needs2fa }
  const kept = session.user as Record<string, unknown>
  if (Object.entries(fresh).some(([key, value]) => kept[key] !== value)) {
    await setUserSession(event, { user: fresh })
  }
})
