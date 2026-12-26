// User accounts of the workspace. One instance is one company: an admin (the
// former single owner) and, in company mode, the people the admin invites.
// An invited user gets a link by email and chooses their own password; the
// admin never knows it.
import { createHash, randomBytes } from 'node:crypto'
import type { Database } from 'better-sqlite3'
import { createError } from 'h3'
import { ROLES, type Role } from '../../shared/permissions'

export type UserStatus = 'invited' | 'active' | 'disabled'

export interface User {
  id: number
  username: string
  name: string
  email: string
  role: Role
  status: UserStatus
  locale: string
  created_at: string
  last_login_at: string | null
  /** 1 when two-factor sign-in is on for this account. */
  totp_enabled: number
}

const COLUMNS =
  'id, username, name, email, role, status, locale, created_at, last_login_at, totp_enabled'
const INVITE_DAYS = 7
export const MIN_PASSWORD_LENGTH = 10
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex')
}

function fail(statusCode: number, statusMessage: string): never {
  throw createError({ statusCode, statusMessage })
}

/**
 * Company mode: more than the one account. It is a property of the
 * installation (`CHOHLE_TEAM=true`), set by whoever runs the server, not a
 * switch inside the app.
 */
export function teamEnabled(): boolean {
  return process.env.CHOHLE_TEAM === 'true'
}

export function listUsers(db: Database): User[] {
  return db.prepare(`SELECT ${COLUMNS} FROM users ORDER BY id`).all() as User[]
}

export function getUser(db: Database, id: number): User | undefined {
  return db.prepare(`SELECT ${COLUMNS} FROM users WHERE id = ?`).get(id) as User | undefined
}

/**
 * Whether this account may be signed in right now. Members exist only in
 * company mode; without it they are locked out, not deleted.
 */
export function maySignIn(user: Pick<User, 'role' | 'status'>): boolean {
  return user.status === 'active' && (user.role === 'admin' || teamEnabled())
}

function activeAdmins(db: Database, exceptId: number): number {
  return (
    db
      .prepare(
        "SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND status = 'active' AND id != ?"
      )
      .get(exceptId) as { n: number }
  ).n
}

// Someone must always be able to manage the workspace.
function keepAnAdmin(db: Database, user: User): void {
  if (user.role === 'admin' && user.status === 'active' && activeAdmins(db, user.id) === 0) {
    fail(409, 'The workspace needs at least one active admin')
  }
}

function newInvite(db: Database, userId: number, issuerId?: number): string {
  const token = randomBytes(32).toString('base64url')
  db.prepare('DELETE FROM user_invites WHERE user_id = ?').run(userId)
  db.prepare(
    `INSERT INTO user_invites (user_id, token_hash, expires_at, created_by)
     VALUES (?, ?, datetime('now', '+${INVITE_DAYS} days'), ?)`
  ).run(userId, hashToken(token), issuerId ?? null)
  return token
}

/**
 * Create an invited user. The returned token goes into the invitation link.
 * `issuerId` is the admin who sends it: the link is good only while they are one.
 */
export function inviteUser(
  db: Database,
  input: { name?: unknown; email?: unknown; role?: unknown },
  issuerId?: number
): { user: User; token: string } {
  if (!teamEnabled()) fail(409, 'Company mode is off (CHOHLE_TEAM)')
  if (typeof input.name !== 'string' || typeof input.email !== 'string') {
    fail(400, 'name and email are required')
  }
  const name = input.name.trim()
  const email = input.email.trim().toLowerCase()
  if (!name || name.length > 80) fail(400, 'A name of 1 to 80 characters is required')
  if (!EMAIL.test(email) || email.length > 200) fail(400, 'A valid email address is required')
  if (!ROLES.includes(input.role as Role)) fail(400, 'role must be admin, member or accountant')
  if (db.prepare('SELECT 1 FROM users WHERE username = ? OR email = ?').get(email, email)) {
    fail(409, 'A user with this email address already exists')
  }

  return db.transaction(() => {
    const info = db
      .prepare(
        "INSERT INTO users (username, name, email, role, status) VALUES (?, ?, ?, ?, 'invited')"
      )
      .run(email, name, email, input.role)
    const id = Number(info.lastInsertRowid)
    return { user: getUser(db, id)!, token: newInvite(db, id, issuerId) }
  })()
}

/** A fresh link for a user: a new invitation, or a way back in after a lost password. */
export function reinviteUser(
  db: Database,
  id: number,
  issuerId?: number
): { user: User; token: string } {
  const user = getUser(db, id)
  if (!user) fail(404, 'Not found')
  if (user.status === 'disabled') fail(409, 'This user is disabled')
  return { user, token: newInvite(db, id, issuerId) }
}

/**
 * The user an invitation link belongs to, or undefined when it is unknown or
 * expired, or when the admin who issued it is no longer an active admin: they
 * saw the link, and must not keep a way in through it.
 */
export function userForInvite(db: Database, token: string): User | undefined {
  if (!token || token.length > 200) return undefined
  return db
    .prepare(
      `SELECT ${COLUMNS.split(', ')
        .map((c) => `u.${c}`)
        .join(', ')}
       FROM user_invites i JOIN users u ON u.id = i.user_id
       WHERE i.token_hash = ? AND i.expires_at > datetime('now') AND u.status != 'disabled'
         AND (i.created_by IS NULL OR EXISTS (
           SELECT 1 FROM users a
           WHERE a.id = i.created_by AND a.role = 'admin' AND a.status = 'active'))`
    )
    .get(hashToken(token)) as User | undefined
}

/** Finish an invitation: store the chosen password (already hashed) and use the link up. */
export function acceptInvite(db: Database, token: string, passwordHash: string): User {
  return db.transaction(() => {
    const user = userForInvite(db, token)
    if (!user) fail(404, 'This link is no longer valid')
    db.prepare("UPDATE users SET password_hash = ?, status = 'active' WHERE id = ?").run(
      passwordHash,
      user.id
    )
    db.prepare('DELETE FROM user_invites WHERE user_id = ?').run(user.id)
    return getUser(db, user.id)!
  })()
}

export function updateUser(
  db: Database,
  id: number,
  change: { role?: unknown; disabled?: unknown; name?: unknown }
): User {
  // Check the whole change first, then write it in one go: a refused part
  // (the last admin cannot be demoted) must not leave the rest saved.
  let name: string | undefined
  if (change.name !== undefined) {
    if (typeof change.name !== 'string') fail(400, 'name must be text')
    name = change.name.trim()
    if (!name || name.length > 80) fail(400, 'A name of 1 to 80 characters is required')
  }
  if (change.role !== undefined && !ROLES.includes(change.role as Role)) {
    fail(400, 'role must be admin, member or accountant')
  }
  if (change.disabled !== undefined && typeof change.disabled !== 'boolean') {
    fail(400, 'disabled must be true or false')
  }

  return db.transaction(() => {
    const user = getUser(db, id)
    if (!user) fail(404, 'Not found')

    if (name !== undefined) db.prepare('UPDATE users SET name = ? WHERE id = ?').run(name, id)
    if (change.role !== undefined && change.role !== user.role) {
      if (change.role !== 'admin') keepAnAdmin(db, user)
      db.prepare('UPDATE users SET role = ? WHERE id = ?').run(change.role, id)
    }
    if (change.disabled === true) {
      keepAnAdmin(db, user)
      db.prepare("UPDATE users SET status = 'disabled' WHERE id = ?").run(id)
      db.prepare('DELETE FROM user_sessions WHERE user_id = ?').run(id)
      db.prepare('DELETE FROM user_invites WHERE user_id = ?').run(id)
    } else if (change.disabled === false && user.status === 'disabled') {
      // Enabling lifts the tie to a Google or Microsoft account: the account
      // is then tied to whoever signs in with its address first (sso.ts).
      // While disabled the tie stays, so the provider account keeps meaning
      // this (refused) account and cannot become a new one under another address.
      db.prepare('DELETE FROM user_identities WHERE user_id = ?').run(id)
      // Back to where the account was: usable if it ever had a password.
      db.prepare(
        "UPDATE users SET status = CASE WHEN password_hash = '' THEN 'invited' ELSE 'active' END WHERE id = ?"
      ).run(id)
    }
    return getUser(db, id)!
  })()
}

export function removeUser(db: Database, id: number): void {
  const user = getUser(db, id)
  if (!user) fail(404, 'Not found')
  keepAnAdmin(db, user)
  db.prepare('DELETE FROM users WHERE id = ?').run(id)
}
