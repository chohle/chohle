// Public on purpose: the second step after Google or Microsoft, for an account
// with two-factor sign-in. The browser proves the first step with what the
// callback left in its session.
import { tryRecordAudit } from '~~/server/utils/audit'
import { clientAddress } from '~~/server/utils/clientAddress'
import {
  clearLoginFailures,
  loginRetryAfter,
  recordLoginFailure
} from '~~/server/utils/loginThrottle'
import { signIn } from '~~/server/utils/signIn'
import type { SsoUser } from '~~/server/utils/sso'
import { checkTwoFactor } from '~~/server/utils/twoFactor'
import { maySignIn } from '~~/server/utils/users'

export default defineEventHandler(async (event) => {
  const client = clientAddress(event) || 'unknown'
  const wait = loginRetryAfter(client)
  if (wait > 0) {
    setHeader(event, 'Retry-After', wait)
    throw createError({ statusCode: 429, statusMessage: 'Too many attempts' })
  }
  const { code } = await readObjectBody<{ code?: unknown }>(event)
  if (typeof code !== 'string' || !code.trim()) {
    throw createError({ statusCode: 400, statusMessage: 'Missing code' })
  }

  const session = await getUserSession(event)
  const secure = { ...((session.secure ?? {}) as Record<string, unknown>) }
  const pending = secure.ssoCode as { userId: number; exp: number } | undefined
  const db = useDb()
  const user =
    pending && pending.exp > Date.now()
      ? (db
          .prepare(
            'SELECT id, username, name, role, status, locale, password_hash FROM users WHERE id = ?'
          )
          .get(pending.userId) as SsoUser | undefined)
      : undefined
  if (!user || !maySignIn(user)) {
    throw createError({ statusCode: 401, statusMessage: 'Start again', data: { expired: true } })
  }
  // Per account as well: the code can be tried from many addresses.
  const codeKey = `code:${user.id}`
  const pair = `${client}|sso:${user.id}`
  const codeWait = loginRetryAfter(codeKey)
  if (codeWait > 0) {
    setHeader(event, 'Retry-After', codeWait)
    throw createError({ statusCode: 429, statusMessage: 'Too many attempts' })
  }
  if (!checkTwoFactor(db, user.id, code)) {
    recordLoginFailure(client)
    recordLoginFailure(pair)
    recordLoginFailure(codeKey)
    tryRecordAudit(db, {
      actor: 'not signed in',
      action: 'auth.login-failed-code',
      target: user.username,
      status: 401,
      ip: client
    })
    throw createError({ statusCode: 401, statusMessage: 'Invalid code' })
  }

  // Used up: the session is rewritten without it before the sign-in.
  delete secure.ssoCode
  const { id: _id, secure: _secure, ...rest } = session
  await replaceUserSession(event, { ...rest, secure })
  clearLoginFailures(codeKey)
  clearLoginFailures(client, pair)
  await signIn(event, user)
  return { ok: true }
})
