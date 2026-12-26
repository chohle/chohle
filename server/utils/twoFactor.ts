// Two-factor sign-in for a user account: setting it up, checking a code at
// sign-in, recovery codes for a lost phone, and switching it off again.
import { createHash, randomBytes } from 'node:crypto'
import type { Database } from 'better-sqlite3'
import { createError } from 'h3'
import { decryptSecret, encryptSecret } from './secrets'
import { newTotpSecret, verifyTotp } from './totp'
import { teamEnabled } from './users'

const RECOVERY_CODES = 8

function fail(statusCode: number, statusMessage: string): never {
  throw createError({ statusCode, statusMessage })
}

function hashCode(code: string): string {
  return createHash('sha256').update(code, 'utf8').digest('hex')
}

// Typed by hand from a piece of paper: ignore case, spaces and dashes.
function normalise(code: string): string {
  return code.toLowerCase().replace(/[^a-z0-9]/g, '')
}

interface Row {
  totp_secret_enc: string | null
  totp_enabled: number
  totp_last_step: number
}

function row(db: Database, userId: number): Row {
  const r = db
    .prepare('SELECT totp_secret_enc, totp_enabled, totp_last_step FROM users WHERE id = ?')
    .get(userId) as Row | undefined
  if (!r) fail(404, 'Not found')
  return r
}

export function twoFactorEnabled(db: Database, userId: number): boolean {
  return !!row(db, userId).totp_enabled
}

/**
 * "Everyone needs two-factor" is a policy of a company workspace, set in its
 * Team tab. Without company mode that tab does not exist, so a stored policy
 * does not apply: each admin decides for their own account, and nobody is held
 * to a rule they have no place to change.
 */
export function twoFactorRequired(db: Database): boolean {
  return (
    teamEnabled() &&
    !!(
      db.prepare('SELECT require_2fa FROM workspace WHERE id = 1').get() as
        { require_2fa: number } | undefined
    )?.require_2fa
  )
}

export function setTwoFactorRequired(db: Database, required: boolean): void {
  db.prepare('UPDATE workspace SET require_2fa = ? WHERE id = 1').run(required ? 1 : 0)
}

/**
 * Start a setup: a new secret, stored but not active. Nothing changes for
 * sign-in until `confirmTwoFactor` has seen a valid code from the app.
 */
export function beginTwoFactor(db: Database, userId: number): string {
  if (row(db, userId).totp_enabled) fail(409, 'Two-factor sign-in is already on')
  const secret = newTotpSecret()
  db.prepare('UPDATE users SET totp_secret_enc = ?, totp_last_step = 0 WHERE id = ?').run(
    encryptSecret(secret),
    userId
  )
  return secret
}

/** Finish a setup with a code from the app. Returns the recovery codes, once. */
export function confirmTwoFactor(db: Database, userId: number, code: string): string[] {
  const r = row(db, userId)
  if (r.totp_enabled) fail(409, 'Two-factor sign-in is already on')
  if (!r.totp_secret_enc) fail(409, 'Start the setup first')
  const step = verifyTotp(decryptSecret(r.totp_secret_enc), code)
  if (step === null) fail(400, 'That code is not right. Check the time on your phone and try again')

  const codes = Array.from({ length: RECOVERY_CODES }, () => {
    const raw = randomBytes(5).toString('hex')
    return `${raw.slice(0, 5)}-${raw.slice(5)}`
  })
  db.transaction(() => {
    db.prepare('UPDATE users SET totp_enabled = 1, totp_last_step = ? WHERE id = ?').run(
      step,
      userId
    )
    db.prepare('DELETE FROM user_recovery_codes WHERE user_id = ?').run(userId)
    // A password link issued before this would still let its holder in.
    db.prepare('DELETE FROM user_invites WHERE user_id = ?').run(userId)
    const insert = db.prepare('INSERT INTO user_recovery_codes (user_id, code_hash) VALUES (?, ?)')
    for (const c of codes) insert.run(userId, hashCode(normalise(c)))
  })()
  return codes
}

/**
 * Check what the user typed at sign-in: a code from the app, or one of the
 * recovery codes. Either is good once.
 */
export function checkTwoFactor(db: Database, userId: number, code: string): boolean {
  const r = row(db, userId)
  if (!r.totp_enabled || !r.totp_secret_enc) return false
  const step = verifyTotp(decryptSecret(r.totp_secret_enc), code, r.totp_last_step)
  if (step !== null) {
    db.prepare('UPDATE users SET totp_last_step = ? WHERE id = ?').run(step, userId)
    return true
  }
  const given = normalise(code)
  if (given.length !== 10) return false
  return (
    db
      .prepare('DELETE FROM user_recovery_codes WHERE user_id = ? AND code_hash = ?')
      .run(userId, hashCode(given)).changes > 0
  )
}

/** Switch it off: by the user (after a password check) or by an admin for a lost phone. */
export function disableTwoFactor(db: Database, userId: number): void {
  row(db, userId)
  db.transaction(() => {
    db.prepare(
      'UPDATE users SET totp_enabled = 0, totp_secret_enc = NULL, totp_last_step = 0 WHERE id = ?'
    ).run(userId)
    db.prepare('DELETE FROM user_recovery_codes WHERE user_id = ?').run(userId)
  })()
}

export function recoveryCodesLeft(db: Database, userId: number): number {
  return (
    db.prepare('SELECT COUNT(*) AS n FROM user_recovery_codes WHERE user_id = ?').get(userId) as {
      n: number
    }
  ).n
}
