// Sessions are stateless sealed cookies, so nothing server-side could revoke
// one. Each session therefore carries a fingerprint of the password hash it
// was created under; once the password changes, older cookies are dropped
// here and the request continues unauthenticated.
import type { H3Event } from 'h3'
import { passwordVersion } from '~~/server/utils/sessionVersion'

// Loading a session for a request that carries none would hand every
// anonymous visitor a fresh cookie, so look first: in exactly the two places
// the session loader reads from, with the same cookie parser it uses.
function carriesSession(event: H3Event): boolean {
  const name = String(useRuntimeConfig(event).session?.name || 'nuxt-auth-session')
  return !!getCookie(event, name) || !!getHeader(event, `x-${name.toLowerCase()}-session`)
}

export default defineEventHandler(async (event) => {
  // The demo signs every visitor in as a guest with no owner password.
  if (isDemo()) return
  const path = event.path || ''
  if (path.startsWith('/_nuxt/') || path.startsWith('/__nuxt')) return
  if (!carriesSession(event)) return

  const session = await getUserSession(event)
  if (!session?.user) return

  const owner = useDb().prepare('SELECT username, password_hash FROM owner WHERE id = 1').get() as
    { username: string; password_hash: string } | undefined
  const valid =
    owner &&
    (session.user as { username?: string }).username === owner.username &&
    session.pwv === passwordVersion(owner.password_hash)
  if (!valid) await clearUserSession(event)
})
