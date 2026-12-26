import { existsSync, readFileSync, rmSync } from 'node:fs'
// The history an admin can read: who did what, when and from where. Every
// request that changes something is recorded by one middleware
// (server/middleware/03.audit.ts), so a new endpoint is covered without anyone
// remembering to log it. Sign-ins and what happens outside a request (the
// command line, an assistant) add their own entries.
//
// What is recorded is the action, never the content: no request body, no
// amounts, no passwords, and nothing secret that travels in an address.
import type { Database } from 'better-sqlite3'
import { withoutTrailingSlashes } from '../../shared/utils/path'

export interface AuditEntry {
  /** The account, when there is one. Kept as a number: the row outlives the user. */
  userId?: number | null
  /** Who it was, as text: a login name, `mcp:<token name>`, `command line`. */
  actor: string
  /** `POST /api/invoices/:id/send`, or a named event such as `auth.login`. */
  action: string
  /** The address it was done to, with ids, without secrets. */
  target?: string
  status?: number
  ip?: string
}

export interface AuditRow {
  id: number
  at: string
  user_id: number | null
  actor: string
  action: string
  target: string
  status: number
  ip: string
}

/**
 * Whether an answered request belongs in the history.
 * - Signed in: what went through, what was refused (403), what broke on the
 *   server and what was cut off, because any of those may have changed data.
 *   Mistakes in the input (400, 404, 409) are not history.
 * - Not signed in: only what went through. Anyone on the internet can produce
 *   refusals without end; failed sign-ins write their own, throttled entries.
 */
export function shouldRecord(status: number, signedIn: boolean): boolean {
  if (status < 400) return true
  return signedIn && (status === 403 || status >= 499)
}

/** Entries older than this are removed. */
export const AUDIT_KEEP_DAYS = 730

const READS = new Set(['GET', 'HEAD', 'OPTIONS'])

// Requests that change nothing, or that write their own, better entry.
const SKIP = [
  /^\/api\/auth\/login$/,
  /^\/api\/auth\/sso\//,
  /^\/api\/email\/preview$/,
  /^\/api\/assistant\/chat$/,
  /^\/api\/_nuxt_icon\//,
  /^\/api\/demo\//
]

/** A path segment that is an id of ours: short and numeric. */
const isId = (segment: string) => /^\d{1,12}$/.test(segment)
/** Something that names a thing in our API: a word, not a value. */
const isWord = (segment: string) => /^[a-z_][a-z0-9_-]{0,31}$/.test(segment)

/**
 * What to record for a request, or null when it is not a change. Segments that
 * are neither a plain id nor a route word (an invitation token, an upload
 * name) are replaced, so the history never holds a secret from an address.
 */
export function describeRequest(
  method: string,
  fullPath: string
): { action: string; target: string } | null {
  const m = method.toUpperCase()
  const path = withoutTrailingSlashes(fullPath.split('?')[0] || '')
  if (READS.has(m) || !path.startsWith('/api/')) return null
  if (SKIP.some((re) => re.test(path))) return null
  const segments = path.split('/').slice(1, 12)
  const pattern = segments.map((s) => (isId(s) ? ':id' : isWord(s) ? s : ':value'))
  const target = segments.map((s) => (isId(s) || isWord(s) ? s : '…'))
  return { action: `${m} /${pattern.join('/')}`, target: `/${target.join('/')}` }
}

export function recordAudit(db: Database, entry: AuditEntry): void {
  db.prepare(
    'INSERT INTO audit_log (user_id, actor, action, target, status, ip) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(
    entry.userId ?? null,
    entry.actor.slice(0, 200),
    entry.action.slice(0, 200),
    (entry.target ?? '').slice(0, 300),
    entry.status ?? 200,
    (entry.ip ?? '').slice(0, 64)
  )
}

/** As recordAudit, but a full disk or a locked database never fails the request it describes. */
export function tryRecordAudit(db: Database, entry: AuditEntry): void {
  try {
    recordAudit(db, entry)
  } catch (err) {
    console.error(`[audit] entry not written: ${(err as Error).message}`)
  }
}

export interface AuditQuery {
  /** Free text, matched against who, what and where. */
  q?: string
  userId?: number
  /** Only what failed or was refused. */
  refusedOnly?: boolean
  /** Entries with an id below this one: the cursor for "more". */
  before?: number
  limit?: number
}

export function listAudit(db: Database, query: AuditQuery = {}): AuditRow[] {
  const where: string[] = []
  const args: unknown[] = []
  const q = (query.q ?? '').trim()
  if (q) {
    // The text is matched as it is, not as a pattern.
    const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`
    where.push(
      "(actor LIKE ? ESCAPE '\\' OR action LIKE ? ESCAPE '\\' OR target LIKE ? ESCAPE '\\' OR ip LIKE ? ESCAPE '\\')"
    )
    args.push(like, like, like, like)
  }
  if (query.userId) {
    where.push('user_id = ?')
    args.push(query.userId)
  }
  if (query.refusedOnly) where.push('status >= 400')
  if (query.before) {
    where.push('id < ?')
    args.push(query.before)
  }
  const limit = Math.min(Math.max(Math.trunc(query.limit ?? 100), 1), 500)
  return db
    .prepare(
      `SELECT id, at, user_id, actor, action, target, status, ip FROM audit_log
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY id DESC LIMIT ?`
    )
    .all(...args, limit) as AuditRow[]
}

export function pruneAudit(db: Database): number {
  return db
    .prepare("DELETE FROM audit_log WHERE at < datetime('now', ?)")
    .run(`-${AUDIT_KEEP_DAYS} days`).changes
}

const STAMPED = new Set(['invoices', 'quotes'])

/**
 * `chohle backup:restore` of a backup older than the history leaves a note
 * beside the database, because that backup has no table to write to. Turn it
 * into the entry once the migrations have run.
 */
export function recordPendingRestore(db: Database): void {
  const note = `${db.name}.restored`
  if (!existsSync(note)) return
  const name = readFileSync(note, 'utf8').trim()
  recordAudit(db, { actor: 'command line', action: 'cli.backup-restore', target: name })
  rmSync(note)
}

/** Remember which account created a record. The table name is one of ours, never input. */
export function stampCreator(
  db: Database,
  table: string,
  id: number | bigint,
  userId: number | undefined
): void {
  if (!userId || !STAMPED.has(table)) return
  db.prepare(`UPDATE ${table} SET created_by = ? WHERE id = ?`).run(userId, id)
}

/** The name to show for "created by": empty when unknown or the account is gone. */
export function creatorName(db: Database, userId: unknown): string {
  if (typeof userId !== 'number') return ''
  const user = db.prepare('SELECT name, username FROM users WHERE id = ?').get(userId) as
    { name: string; username: string } | undefined
  return user ? user.name || user.username : ''
}
