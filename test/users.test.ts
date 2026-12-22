import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runMigrations } from '../server/utils/migrate'
import {
  acceptInvite,
  inviteUser,
  listUsers,
  maySignIn,
  reinviteUser,
  removeUser,
  updateUser,
  userForInvite
} from '../server/utils/users'
import { mayOpenPage, memberMayCallApi, setupOnlyApi } from '../shared/permissions'

let db: Database.Database

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  db.prepare(
    "INSERT INTO users (id, username, password_hash, role, status) VALUES (1, 'owner', 'h', 'admin', 'active')"
  ).run()
})

const invite = (email = 'anna@example.com', role = 'member') =>
  inviteUser(db, { name: 'Anna', email, role })

describe('migration from the single owner', () => {
  it('turns the owner into the first admin and keeps the login', () => {
    const old = new Database(':memory:')
    old.exec(`
      CREATE TABLE schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime('now')));
    `)
    runMigrations(old)
    // Rebuild the state just before 0051 by hand: an owner row, no users.
    old.exec("DELETE FROM schema_migrations WHERE name = '0051_users'")
    old.exec('DROP TABLE user_invites; DROP TABLE users; DROP TABLE workspace;')
    old.exec(
      "CREATE TABLE owner (id INTEGER PRIMARY KEY CHECK (id = 1), username TEXT NOT NULL, password_hash TEXT NOT NULL, locale TEXT NOT NULL DEFAULT 'en')"
    )
    old.exec("INSERT INTO owner VALUES (1, 'me', 'secret-hash', 'de')")
    runMigrations(old)
    expect(
      old.prepare('SELECT id, username, password_hash, role, status, locale FROM users').all()
    ).toEqual([
      {
        id: 1,
        username: 'me',
        password_hash: 'secret-hash',
        role: 'admin',
        status: 'active',
        locale: 'de'
      }
    ])
  })
})

afterEach(() => vi.unstubAllEnvs())

describe('company mode', () => {
  it('refuses invitations while it is off', () => {
    vi.stubEnv('CHOHLE_TEAM', 'false')
    expect(() => invite()).toThrow(/Company mode is off/)
  })

  it('locks members out, not admins, when switched off', () => {
    vi.stubEnv('CHOHLE_TEAM', 'true')
    const { user, token } = invite()
    const member = acceptInvite(db, token, 'hash')
    expect(member.id).toBe(user.id)
    expect(maySignIn(member)).toBe(true)
    vi.stubEnv('CHOHLE_TEAM', 'false')
    expect(maySignIn(member)).toBe(false)
    expect(maySignIn({ role: 'admin', status: 'active' })).toBe(true)
  })
})

describe('invitations', () => {
  beforeEach(() => vi.stubEnv('CHOHLE_TEAM', 'true'))

  it('creates an invited user who cannot sign in until the link is used', () => {
    const { user, token } = invite('Anna@Example.com')
    expect(user).toMatchObject({ username: 'anna@example.com', status: 'invited', role: 'member' })
    expect(maySignIn(user)).toBe(false)
    expect(JSON.stringify(db.prepare('SELECT * FROM user_invites').all())).not.toContain(token)
    expect(userForInvite(db, token)?.id).toBe(user.id)
  })

  it('works once', () => {
    const { token } = invite()
    expect(acceptInvite(db, token, 'hash').status).toBe('active')
    expect(userForInvite(db, token)).toBeUndefined()
    expect(() => acceptInvite(db, token, 'other')).toThrow(/no longer valid/)
  })

  it('expires, and a new link replaces the old one', () => {
    const { user, token } = invite()
    const again = reinviteUser(db, user.id)
    expect(userForInvite(db, token)).toBeUndefined()
    expect(userForInvite(db, again.token)?.id).toBe(user.id)
    db.prepare("UPDATE user_invites SET expires_at = datetime('now', '-1 minute')").run()
    expect(userForInvite(db, again.token)).toBeUndefined()
  })

  it('rejects a second user with the same address and bad input', () => {
    invite()
    expect(() => invite('ANNA@example.com')).toThrow(/already exists/)
    expect(() => invite('not-an-address')).toThrow(/valid email/)
    expect(() => inviteUser(db, { name: 'X', email: 'x@example.com', role: 'owner' })).toThrow()
    expect(() => inviteUser(db, { name: ' ', email: 'x@example.com', role: 'member' })).toThrow()
  })

  it('does not work for a disabled user', () => {
    const { user, token } = invite()
    updateUser(db, user.id, { disabled: true })
    expect(userForInvite(db, token)).toBeUndefined()
    expect(() => reinviteUser(db, user.id)).toThrow(/disabled/)
  })
})

describe('managing users', () => {
  beforeEach(() => vi.stubEnv('CHOHLE_TEAM', 'true'))

  it('never leaves the workspace without an active admin', () => {
    expect(() => updateUser(db, 1, { role: 'member' })).toThrow(/at least one active admin/)
    expect(() => updateUser(db, 1, { disabled: true })).toThrow(/at least one active admin/)
    expect(() => removeUser(db, 1)).toThrow(/at least one active admin/)

    // An invited admin does not count: they cannot sign in yet.
    const second = invite('b@example.com', 'admin')
    expect(() => updateUser(db, 1, { role: 'member' })).toThrow()
    acceptInvite(db, second.token, 'hash')
    expect(updateUser(db, 1, { role: 'member' }).role).toBe('member')
  })

  it('disables and re-enables to the state the account was in', () => {
    const invited = invite('c@example.com').user
    updateUser(db, invited.id, { disabled: true })
    expect(updateUser(db, invited.id, { disabled: false }).status).toBe('invited')

    const { user, token } = invite('d@example.com')
    acceptInvite(db, token, 'hash')
    expect(updateUser(db, user.id, { disabled: true }).status).toBe('disabled')
    expect(updateUser(db, user.id, { disabled: false }).status).toBe('active')
  })

  it('saves nothing of a change that is refused in part', () => {
    expect(() => updateUser(db, 1, { name: 'Changed', disabled: true })).toThrow(/at least one/)
    expect(listUsers(db)[0]!.name).not.toBe('Changed')
  })

  it('takes true and false for disabled, not something that looks like them', () => {
    vi.stubEnv('CHOHLE_TEAM', 'true')
    const { user } = invite()
    expect(() => updateUser(db, user.id, { disabled: 'false' })).toThrow(/true or false/)
    expect(() => updateUser(db, user.id, { name: 7 })).toThrow(/text/)
    expect(() => inviteUser(db, { name: ['A'], email: 'b@example.com', role: 'member' })).toThrow(
      /required/
    )
    expect(listUsers(db).find((u) => u.id === user.id)!.status).toBe('invited')
  })

  it('removes a user together with their open invitation', () => {
    const { user } = invite()
    removeUser(db, user.id)
    expect(listUsers(db).map((u) => u.id)).toEqual([1])
    expect(db.prepare('SELECT COUNT(*) AS n FROM user_invites').get()).toEqual({ n: 0 })
  })
})

describe('what a member may reach', () => {
  it('allows the daily work', () => {
    expect(memberMayCallApi('GET', '/api/customers')).toBe(true)
    expect(memberMayCallApi('POST', '/api/invoices/7/send')).toBe(true)
    expect(memberMayCallApi('GET', '/api/invite/abc')).toBe(true)
    expect(memberMayCallApi('POST', '/api/invite/abc')).toBe(true)
    expect(memberMayCallApi('PUT', '/api/quotes/3?x=1')).toBe(true)
    expect(memberMayCallApi('GET', '/api/sender')).toBe(true)
    expect(memberMayCallApi('POST', '/api/auth/change-password')).toBe(true)
  })

  it('keeps finance, settings and users for the admin', () => {
    for (const path of [
      '/api/expenses',
      '/api/income',
      '/api/bank/transactions',
      '/api/payments',
      '/api/reminders',
      '/api/tax-export',
      '/api/summary',
      '/api/activity',
      '/api/triage',
      '/api/mailboxes',
      '/api/mcp/tokens',
      '/api/team',
      '/api/assistant/chat',
      '/api/something-new'
    ]) {
      expect(memberMayCallApi('GET', path), path).toBe(false)
    }
    expect(memberMayCallApi('PUT', '/api/sender')).toBe(false)
    expect(memberMayCallApi('POST', '/api/signatures')).toBe(false)
    // A prefix is not enough: the segment has to match.
    expect(memberMayCallApi('GET', '/api/customers-export')).toBe(false)
  })

  it('keeps reminders with the admin although invoices are open', () => {
    expect(memberMayCallApi('POST', '/api/invoices/7/remind')).toBe(false)
    expect(memberMayCallApi('POST', '/api/invoices/7/remind/?preview=1')).toBe(false)
  })

  it('lets a member manage their own two-factor sign-in', () => {
    expect(memberMayCallApi('GET', '/api/auth/2fa')).toBe(true)
    expect(memberMayCallApi('POST', '/api/auth/2fa/enable')).toBe(true)
    expect(memberMayCallApi('DELETE', '/api/team/users/1/2fa')).toBe(false)
    expect(memberMayCallApi('GET', '/api/auth/2fax')).toBe(false)
  })

  it('leaves an account that owes the two-factor setup nothing but the setup', () => {
    for (const path of [
      '/api/auth/2fa',
      '/api/auth/2fa/',
      '/api/auth/2fa/setup?x=1',
      '/api/auth/2fa/enable',
      '/api/_auth/session',
      '/api/locale',
      '/api/_nuxt_icon/lucide.json'
    ]) {
      expect(setupOnlyApi(path), path).toBe(true)
    }
    for (const path of [
      '/api/invoices',
      '/api/auth/change-password',
      '/api/auth/2fax',
      '/api/locales',
      '/api/team',
      '/api/customers?next=/api/auth/2fa'
    ]) {
      expect(setupOnlyApi(path), path).toBe(false)
    }
  })

  it('applies the same split to pages', () => {
    expect(mayOpenPage('member', '/invoices/7')).toBe(true)
    expect(mayOpenPage('member', '/sales/3')).toBe(true)
    expect(mayOpenPage('member', '/procurement')).toBe(false)
    expect(mayOpenPage('member', '/')).toBe(false)
    expect(mayOpenPage('member', '/banking')).toBe(false)
    expect(mayOpenPage('admin', '/banking')).toBe(true)
    expect(mayOpenPage(undefined, '/banking')).toBe(true)
  })
})
