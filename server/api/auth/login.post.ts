import {
  clearLoginFailures,
  loginRetryAfter,
  recordLoginFailure
} from '~~/server/utils/loginThrottle'
import { passwordVersion } from '~~/server/utils/sessionVersion'

export default defineEventHandler(async (event) => {
  // Behind the bundled Caddy the socket address is the proxy, so key on the
  // forwarded client address.
  const client = getRequestIP(event, { xForwardedFor: true }) || 'unknown'
  const wait = loginRetryAfter(client)
  if (wait > 0) {
    setHeader(event, 'Retry-After', wait)
    throw createError({ statusCode: 429, statusMessage: 'Too many attempts' })
  }

  const body = (await readBody(event).catch(() => null)) as Record<string, unknown> | null
  const username = body?.username
  const password = body?.password
  if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) {
    throw createError({ statusCode: 400, statusMessage: 'Missing credentials' })
  }

  const owner = useDb()
    .prepare('SELECT username, password_hash, locale FROM owner WHERE id = 1')
    .get() as { username: string; password_hash: string; locale: string } | undefined

  // Always run the hash comparison so the response time does not reveal
  // whether the username was right.
  const passwordOk = owner ? await verifyPassword(owner.password_hash, password) : false
  if (!owner || owner.username !== username || !passwordOk) {
    recordLoginFailure(client)
    throw createError({ statusCode: 401, statusMessage: 'Invalid credentials' })
  }

  clearLoginFailures(client)
  await setUserSession(event, {
    user: { username: owner.username, locale: owner.locale },
    pwv: passwordVersion(owner.password_hash)
  })
  return { ok: true }
})
