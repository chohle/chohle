// Sign-ins, one row each. The session cookie is sealed and cannot be forged,
// but on its own it cannot be taken back either: a stolen cookie would work
// until it expires. A cookie is therefore only accepted while its row exists,
// which gives every account a list of where it is signed in and a way to end
// any of them.
import { createHash, randomBytes } from 'node:crypto'
import type { Database } from 'better-sqlite3'

export interface SessionRow {
  id: number
  device: string
  ip: string
  created_at: string
  last_seen_at: string
}

/** Sessions unused for this long are removed; matches the cookie's lifetime. */
export const SESSION_MAX_AGE_DAYS = 30
/** How often a session's "last seen" is written, at most. */
const TOUCH_EVERY_SECONDS = 300

function hash(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex')
}

/** "Firefox on Windows" from a User-Agent header. Coarse on purpose. */
export function describeAgent(userAgent: string | undefined): string {
  const ua = userAgent ?? ''
  // On iOS every browser carries "Safari/" and its own short name instead of
  // the desktop one.
  const browser = /Edg\/|EdgiOS\//.test(ua)
    ? 'Edge'
    : /OPR\/|Opera/.test(ua)
      ? 'Opera'
      : /Firefox\/|FxiOS\//.test(ua)
        ? 'Firefox'
        : /Chrome\/|CriOS\//.test(ua)
          ? 'Chrome'
          : /Safari\//.test(ua)
            ? 'Safari'
            : ''
  const system = /iPhone|iPad|iPod/.test(ua)
    ? 'iOS'
    : /Android/.test(ua)
      ? 'Android'
      : /Windows/.test(ua)
        ? 'Windows'
        : /Mac OS X|Macintosh/.test(ua)
          ? 'macOS'
          : /Linux/.test(ua)
            ? 'Linux'
            : ''
  if (browser && system) return `${browser} on ${system}`
  return browser || system || 'Unknown device'
}

/**
 * Record a sign-in. Returns the secret that goes into the session cookie and
 * whether this account has not been used from this kind of device before. The
 * very first sign-in of an account is not "new": there is nothing to compare.
 */
export function startSession(
  db: Database,
  userId: number,
  client: { ip: string; userAgent?: string }
): { sid: string; id: number; device: string; newDevice: boolean } {
  const sid = randomBytes(32).toString('hex')
  const device = describeAgent(client.userAgent)
  // The whole header, not the short name: a different browser version on
  // another machine is a different device for this purpose.
  const deviceHash = hash(`${userId}:${client.userAgent ?? ''}`)
  return db.transaction(() => {
    const known = db
      .prepare('SELECT COUNT(*) AS n FROM user_devices WHERE user_id = ?')
      .get(userId) as {
      n: number
    }
    const seen = db
      .prepare('SELECT 1 FROM user_devices WHERE user_id = ? AND device_hash = ?')
      .get(userId, deviceHash)
    db.prepare(
      `INSERT INTO user_devices (user_id, device_hash) VALUES (?, ?)
       ON CONFLICT (user_id, device_hash) DO UPDATE SET last_seen_at = datetime('now')`
    ).run(userId, deviceHash)
    const { lastInsertRowid } = db
      .prepare('INSERT INTO user_sessions (user_id, token_hash, device, ip) VALUES (?, ?, ?, ?)')
      .run(userId, hash(sid), device, client.ip.slice(0, 64))
    return { sid, id: Number(lastInsertRowid), device, newDevice: known.n > 0 && !seen }
  })()
}

/**
 * The session a cookie belongs to, if it is still open and this user's. Keeps
 * "last seen" roughly current without a write on every request.
 */
export function openSession(
  db: Database,
  userId: number,
  sid: unknown
): { id: number } | undefined {
  if (typeof sid !== 'string' || !sid) return undefined
  const row = db
    .prepare(
      `SELECT id, (strftime('%s', 'now') - strftime('%s', last_seen_at)) AS idle
       FROM user_sessions WHERE token_hash = ? AND user_id = ?`
    )
    .get(hash(sid), userId) as { id: number; idle: number } | undefined
  if (!row) return undefined
  if (row.idle > SESSION_MAX_AGE_DAYS * 86400) {
    db.prepare('DELETE FROM user_sessions WHERE id = ?').run(row.id)
    return undefined
  }
  if (row.idle > TOUCH_EVERY_SECONDS) {
    db.prepare("UPDATE user_sessions SET last_seen_at = datetime('now') WHERE id = ?").run(row.id)
  }
  return { id: row.id }
}

export function listSessions(db: Database, userId: number): SessionRow[] {
  return db
    .prepare(
      `SELECT id, device, ip, created_at, last_seen_at FROM user_sessions
       WHERE user_id = ? ORDER BY last_seen_at DESC, id DESC`
    )
    .all(userId) as SessionRow[]
}

/**
 * Give an open session a new secret and return it. After a password change
 * the browser that stays signed in gets one, so a request still on its way
 * with the old cookie is refused without taking the session down with it.
 */
export function rotateSession(db: Database, id: number): string {
  const sid = randomBytes(32).toString('hex')
  db.prepare('UPDATE user_sessions SET token_hash = ? WHERE id = ?').run(hash(sid), id)
  return sid
}

/** End one session of this user. False when it is not theirs or already gone. */
export function endSession(db: Database, userId: number, id: number): boolean {
  return (
    db.prepare('DELETE FROM user_sessions WHERE id = ? AND user_id = ?').run(id, userId).changes > 0
  )
}

/** End the session a cookie belongs to (sign-out). */
export function endSessionByToken(db: Database, sid: unknown): void {
  if (typeof sid !== 'string' || !sid) return
  db.prepare('DELETE FROM user_sessions WHERE token_hash = ?').run(hash(sid))
}

/** End every session of this user but one. Returns how many were ended. */
export function endOtherSessions(db: Database, userId: number, keepId: number | null): number {
  return db
    .prepare('DELETE FROM user_sessions WHERE user_id = ? AND id IS NOT ?')
    .run(userId, keepId).changes
}

export function pruneSessions(db: Database): number {
  return db
    .prepare(`DELETE FROM user_sessions WHERE last_seen_at < datetime('now', ?)`)
    .run(`-${SESSION_MAX_AGE_DAYS} days`).changes
}
