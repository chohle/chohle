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
import {
  accountantMayCallApi,
  mayCallApi,
  mayOpenPage,
  mayWrite,
  memberMayCallApi,
  setupOnlyApi
} from '../shared/permissions'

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

describe('migration to three roles', () => {
  it('keeps every account and what hangs on it, and never reuses an id', () => {
    const old = new Database(':memory:')
    old.pragma('foreign_keys = ON')
    runMigrations(old)
    old.exec(`
      INSERT INTO users (id, username, role, status, totp_enabled) VALUES
        (1, 'owner', 'admin', 'active', 1), (2, 'anna', 'member', 'active', 0), (3, 'gone', 'member', 'active', 0);
      INSERT INTO user_invites (user_id, token_hash, expires_at) VALUES (2, 'h', '2030-01-01');
      INSERT INTO user_recovery_codes (user_id, code_hash) VALUES (1, 'c');
      DELETE FROM users WHERE id = 3;
    `)
    // Back to the state before the migration, with the data in place.
    old.exec("DELETE FROM schema_migrations WHERE name = '0056_accountant_role'")
    expect(runMigrations(old).applied).toEqual(['0056_accountant_role'])

    expect(old.prepare('SELECT id, username, role, totp_enabled FROM users').all()).toEqual([
      { id: 1, username: 'owner', role: 'admin', totp_enabled: 1 },
      { id: 2, username: 'anna', role: 'member', totp_enabled: 0 }
    ])
    expect(old.prepare('SELECT user_id FROM user_invites').all()).toEqual([{ user_id: 2 }])
    expect(old.prepare('SELECT user_id FROM user_recovery_codes').all()).toEqual([{ user_id: 1 }])
    // The removed account's id stays retired: the history still names it.
    const { lastInsertRowid } = old
      .prepare("INSERT INTO users (username, role) VALUES ('meier', 'accountant')")
      .run()
    expect(lastInsertRowid).toBe(4)
    expect(() =>
      old.prepare("INSERT INTO users (username, role) VALUES ('x', 'owner')").run()
    ).toThrow(/CHECK/)
    // Removing an account still takes its invitations along.
    old.prepare('DELETE FROM users WHERE id = 2').run()
    expect(old.prepare('SELECT COUNT(*) AS n FROM user_invites').get()).toEqual({ n: 0 })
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

  it('a link stops working when the admin who issued it is demoted, disabled or removed', () => {
    const second = inviteUser(db, { name: 'Bea', email: 'bea@example.com', role: 'admin' }, 1)
    acceptInvite(db, second.token, 'hash')
    const issuer = second.user.id

    const { user } = invite()
    const link = () => reinviteUser(db, user.id, issuer).token
    expect(userForInvite(db, link())?.id).toBe(user.id)

    const demoted = link()
    updateUser(db, issuer, { role: 'member' })
    expect(userForInvite(db, demoted)).toBeUndefined()
    updateUser(db, issuer, { role: 'admin' })

    const disabled = link()
    updateUser(db, issuer, { disabled: true })
    expect(userForInvite(db, disabled)).toBeUndefined()
    updateUser(db, issuer, { disabled: false })

    const removed = link()
    removeUser(db, issuer)
    expect(userForInvite(db, removed)).toBeUndefined()
    expect(db.prepare('SELECT COUNT(*) AS n FROM user_invites').get()).toEqual({ n: 0 })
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
    expect(memberMayCallApi('GET', '/api/summary/work')).toBe(true)
    expect(memberMayCallApi('GET', '/api/summary')).toBe(false)
    expect(memberMayCallApi('GET', '/api/summary/year')).toBe(false)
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
    expect(memberMayCallApi('POST', '/api/invoices/7/remind/letter')).toBe(false)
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
    expect(mayOpenPage('member', '/')).toBe(true)
    expect(mayOpenPage('member', '/banking')).toBe(false)
    expect(mayOpenPage('admin', '/banking')).toBe(true)
    expect(mayOpenPage(undefined, '/banking')).toBe(true)
  })

  it('lets an accountant read the books and change nothing', () => {
    for (const path of [
      '/api/invoices',
      '/api/invoices/7/qrbill',
      '/api/expenses',
      '/api/attachments/3',
      '/api/income/overview',
      '/api/bank/transactions?status=open',
      '/api/bank/connection',
      '/api/tax-export/2026',
      '/api/summary/year',
      '/api/projects/4',
      '/api/projects/4/invoices',
      '/api/sender'
    ]) {
      expect(accountantMayCallApi('GET', path), path).toBe(true)
      for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
        expect(accountantMayCallApi(method, path), `${method} ${path}`).toBe(false)
      }
    }
    // Not part of the books, not even to read.
    for (const path of [
      '/api/team',
      '/api/audit',
      '/api/mcp/tokens',
      '/api/mailboxes',
      '/api/triage',
      '/api/conversations',
      '/api/assistant/status',
      '/api/signatures',
      '/api/bank/connection/ini-letter',
      '/api/projects/4/emails',
      '/api/projects/4/emails/',
      '/api/bank/connection/sync',
      '/api/invoices-export'
    ]) {
      expect(accountantMayCallApi('GET', path), path).toBe(false)
    }
  })

  it('leaves an accountant their own account', () => {
    expect(accountantMayCallApi('POST', '/api/auth/change-password')).toBe(true)
    expect(accountantMayCallApi('POST', '/api/auth/2fa/enable')).toBe(true)
    expect(accountantMayCallApi('DELETE', '/api/auth/sessions/3')).toBe(true)
    expect(accountantMayCallApi('PUT', '/api/locale')).toBe(true)
    expect(accountantMayCallApi('DELETE', '/api/_auth/session')).toBe(true)
  })

  it('asks the right list for each role', () => {
    expect(mayCallApi('admin', 'DELETE', '/api/team/users/2')).toBe(true)
    expect(mayCallApi('member', 'POST', '/api/invoices')).toBe(true)
    expect(mayCallApi('member', 'GET', '/api/expenses')).toBe(false)
    expect(mayCallApi('accountant', 'GET', '/api/expenses')).toBe(true)
    expect(mayCallApi('accountant', 'POST', '/api/invoices')).toBe(false)
    // Letters: members write them, only an admin pays for the post.
    expect(mayCallApi('member', 'PUT', '/api/letters/3')).toBe(true)
    expect(mayCallApi('member', 'POST', '/api/letters/3/post')).toBe(false)
    expect(mayCallApi('member', 'POST', '/api/letters/3/post/refresh')).toBe(false)
    expect(mayCallApi('member', 'POST', '/api/letters/3/post/release')).toBe(false)
    expect(mayCallApi('accountant', 'GET', '/api/letters/3/pdf')).toBe(true)
    expect(mayCallApi('accountant', 'POST', '/api/letters/3/post')).toBe(false)
    expect(mayWrite('accountant')).toBe(false)
    expect(mayWrite('member')).toBe(true)
    expect(mayWrite(undefined)).toBe(true)
  })

  it('opens the pages of the books for an accountant, and nothing else', () => {
    for (const page of [
      '/',
      '/invoices/7',
      '/expenses',
      '/banking',
      '/tax-export',
      '/procurement/2'
    ]) {
      expect(mayOpenPage('accountant', page), page).toBe(true)
    }
    for (const page of ['/audit', '/triage', '/conversations', '/assistant']) {
      expect(mayOpenPage('accountant', page), page).toBe(false)
    }
  })
})
