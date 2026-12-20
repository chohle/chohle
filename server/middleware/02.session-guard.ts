// Sessions are stateless sealed cookies, so nothing server-side could revoke
// one. Each session therefore carries a fingerprint of the password hash it
// was created under; once the password changes, older cookies are dropped
// here and the request continues unauthenticated.
import { passwordVersion } from '~~/server/utils/sessionVersion'

export default defineEventHandler(async (event) => {
  // The demo signs every visitor in as a guest with no owner password.
  if (isDemo()) return
  const path = event.path || ''
  if (path.startsWith('/_nuxt/') || path.startsWith('/__nuxt')) return
  if (!(getHeader(event, 'cookie') || '').includes('nuxt-auth-session=')) return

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
