import { randomUUID } from 'node:crypto'
import { tryRecordAudit } from '~~/server/utils/audit'
import type { H3Event } from 'h3'
import { addressKey, clientAddress } from '~~/server/utils/clientAddress'
import {
  clearLoginFailures,
  loginRetryAfter,
  oneAtATime,
  recordLoginFailure
} from '~~/server/utils/loginThrottle'
import { signIn } from '~~/server/utils/signIn'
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

export default defineEventHandler((event) =>
  oneAtATime(addressKey(clientAddress(event) || 'unknown'), () => login(event))
)

async function login(event: H3Event) {
  const ip = clientAddress(event) || 'unknown'
  const client = addressKey(ip)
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

  // This client's attempts at this one name, so that a success here clears no
  // more than its own failures.
  const pair = `${client}|${username.trim().toLowerCase().slice(0, 100)}`
  const db = useDb()
  // The name that was tried is kept, cut short: it is what tells an admin
  // whether someone is guessing at a real account.
  const failed = (name: string, action = 'auth.login-failed') =>
    tryRecordAudit(db, {
      actor: 'not signed in',
      action,
      target: name.trim().slice(0, 100),
      status: 401,
      ip
    })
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
    recordLoginFailure(pair)
    failed(username)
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
    const codeKey = `code:${user.id}`
    const codeWait = loginRetryAfter(codeKey)
    if (codeWait > 0) {
      setHeader(event, 'Retry-After', codeWait)
      throw createError({ statusCode: 429, statusMessage: 'Too many attempts' })
    }
    if (!checkTwoFactor(db, user.id, code)) {
      recordLoginFailure(client)
      recordLoginFailure(pair)
      recordLoginFailure(codeKey)
      failed(username, 'auth.login-failed-code')
      throw createError({
        statusCode: 401,
        statusMessage: 'Invalid code',
        data: { needsCode: true }
      })
    }
    clearLoginFailures(codeKey)
  }

  clearLoginFailures(client, pair)
  await signIn(event, user)
  return { ok: true }
}
