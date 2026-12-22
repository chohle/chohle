import { randomUUID } from 'node:crypto'
import { clientAddress } from '~~/server/utils/clientAddress'
import {
  clearLoginFailures,
  loginRetryAfter,
  recordLoginFailure
} from '~~/server/utils/loginThrottle'
import { sessionUserOf } from '~~/server/utils/sessionUser'
import { passwordVersion } from '~~/server/utils/sessionVersion'
import { checkTwoFactor, twoFactorEnabled } from '~~/server/utils/twoFactor'
import { maySignIn } from '~~/server/utils/users'
import type { Role } from '~~/shared/permissions'

// A hash of a password nobody knows, compared against when the name is unknown
// or has no password yet, so those cases take as long as a wrong password.
let dummyHash: Promise<string> | undefined
function dummy(): Promise<string> {
  dummyHash ??= hashPassword(randomUUID())
  return dummyHash
}

export default defineEventHandler(async (event) => {
  const client = clientAddress(event) || 'unknown'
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

  const db = useDb()
  // A fresh installation: tell the person at the login page what is missing,
  // instead of "wrong password" for an account that cannot exist.
  if (!db.prepare('SELECT 1 FROM users LIMIT 1').get()) {
    throw createError({
      statusCode: 409,
      statusMessage: 'No account exists yet',
      data: { noAccount: true }
    })
  }
  const user = db
    .prepare(
      'SELECT id, username, name, role, status, locale, password_hash FROM users WHERE username = ?'
    )
    .get(username.trim()) as
    | {
        id: number
        username: string
        name: string
        role: Role
        status: 'invited' | 'active' | 'disabled'
        locale: string
        password_hash: string
      }
    | undefined

  // Always run a hash comparison so the response time does not reveal whether
  // the name exists. An invited user has no password yet and can never match.
  const passwordOk = await verifyPassword(user?.password_hash || (await dummy()), password)
  if (!user || !user.password_hash || !passwordOk || !maySignIn(user)) {
    recordLoginFailure(client)
    throw createError({ statusCode: 401, statusMessage: 'Invalid credentials' })
  }

  // Second step. A right password without a code is not a failed attempt; the
  // page asks for the code and sends both again. A wrong code is one.
  if (twoFactorEnabled(db, user.id)) {
    const code = body?.code
    if (typeof code !== 'string' || !code.trim()) {
      throw createError({
        statusCode: 401,
        statusMessage: 'Code required',
        data: { needsCode: true }
      })
    }
    if (!checkTwoFactor(db, user.id, code)) {
      recordLoginFailure(client)
      throw createError({
        statusCode: 401,
        statusMessage: 'Invalid code',
        data: { needsCode: true }
      })
    }
  }

  clearLoginFailures(client)
  db.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").run(user.id)
  await setUserSession(event, {
    user: sessionUserOf(user),
    pwv: passwordVersion(user.password_hash)
  })
  return { ok: true }
})
