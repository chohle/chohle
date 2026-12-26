// The password asked for again before a change that weakens the account
// (a new password, two-factor sign-in off). The session alone must not be
// enough to guess at it without limit or trace.
import type { Database } from 'better-sqlite3'
import type { H3Event } from 'h3'
import { tryRecordAudit } from './audit'
import { clientAddress } from './clientAddress'
import { clearLoginFailures, loginRetryAfter, recordLoginFailure } from './loginThrottle'

export async function requirePasswordAgain(
  event: H3Event,
  db: Database,
  me: { id: number; username: string },
  password: unknown,
  message: string
): Promise<void> {
  const key = `again:${me.id}`
  const wait = loginRetryAfter(key)
  if (wait > 0) {
    setHeader(event, 'Retry-After', wait)
    throw createError({ statusCode: 429, statusMessage: 'Too many attempts' })
  }
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(me.id) as
    { password_hash: string } | undefined
  if (
    typeof password !== 'string' ||
    !row ||
    !(await verifyPassword(row.password_hash, password))
  ) {
    recordLoginFailure(key)
    tryRecordAudit(db, {
      userId: me.id,
      actor: me.username,
      action: 'auth.password-check-failed',
      target: me.username,
      status: 401,
      ip: clientAddress(event) || 'unknown'
    })
    throw createError({ statusCode: 401, statusMessage: message })
  }
  clearLoginFailures(key)
}
