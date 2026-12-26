// Access tokens for the MCP endpoint (server/routes/mcp.ts). A token is 32
// random bytes, so a plain SHA-256 is enough to store it safely: there is
// nothing to guess. The token is returned once, on creation, and never again.
import { createHash, randomBytes } from 'node:crypto'
import type { Database } from 'better-sqlite3'

export type TokenScope = 'read' | 'write'

export interface ApiToken {
  id: number
  name: string
  /** The last characters of the token, to tell tokens apart in the list. */
  hint: string
  scope: TokenScope
  created_at: string
  last_used_at: string | null
}

const PREFIX = 'chohle_'
const MAX_TOKENS = 20
const COLUMNS = 'id, name, hint, scope, created_at, last_used_at'

function hash(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex')
}

export function listApiTokens(db: Database): ApiToken[] {
  return db.prepare(`SELECT ${COLUMNS} FROM api_tokens ORDER BY id DESC`).all() as ApiToken[]
}

/** Create a token. `token` in the result is the only time it is ever visible. */
export function createApiToken(
  db: Database,
  input: { name: unknown; scope: unknown },
  createdBy?: number
): ApiToken & { token: string } {
  const name = String(input.name ?? '').trim()
  if (!name || name.length > 60) {
    throw createError({
      statusCode: 400,
      statusMessage: 'A name of 1 to 60 characters is required'
    })
  }
  if (input.scope !== 'read' && input.scope !== 'write') {
    throw createError({ statusCode: 400, statusMessage: 'scope must be read or write' })
  }
  const count = (db.prepare('SELECT COUNT(*) AS n FROM api_tokens').get() as { n: number }).n
  if (count >= MAX_TOKENS) {
    throw createError({ statusCode: 409, statusMessage: 'Too many tokens, revoke one first' })
  }

  const token = PREFIX + randomBytes(32).toString('base64url')
  const info = db
    .prepare(
      'INSERT INTO api_tokens (name, token_hash, hint, scope, created_by) VALUES (?, ?, ?, ?, ?)'
    )
    .run(name, hash(token), token.slice(-4), input.scope, createdBy ?? null)
  const row = db
    .prepare(`SELECT ${COLUMNS} FROM api_tokens WHERE id = ?`)
    .get(info.lastInsertRowid) as ApiToken
  return { ...row, token }
}

export function revokeApiToken(db: Database, id: number): boolean {
  return db.prepare('DELETE FROM api_tokens WHERE id = ?').run(id).changes > 0
}

/**
 * The token row a presented token belongs to, or null. Records the use. A
 * token works only while the admin who created it is an active admin: it
 * carries their access, and must not outlast it.
 */
export function verifyApiToken(db: Database, presented: string | undefined): ApiToken | null {
  if (!presented || !presented.startsWith(PREFIX) || presented.length > 200) return null
  const row = db
    .prepare(
      `SELECT ${COLUMNS} FROM api_tokens t
       WHERE token_hash = ? AND (t.created_by IS NULL OR EXISTS (
         SELECT 1 FROM users u
         WHERE u.id = t.created_by AND u.role = 'admin' AND u.status = 'active'))`
    )
    .get(hash(presented)) as ApiToken | undefined
  if (!row) return null
  // Minute precision is plenty, and it keeps a busy client from writing on
  // every single call.
  db.prepare(
    `UPDATE api_tokens SET last_used_at = datetime('now')
     WHERE id = ? AND (last_used_at IS NULL OR last_used_at < datetime('now', '-1 minute'))`
  ).run(row.id)
  return row
}
