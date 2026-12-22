import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  describeRequest,
  listAudit,
  pruneAudit,
  recordPendingRestore,
  recordAudit,
  shouldRecord,
  stampCreator
} from '../server/utils/audit'
import { runMigrations } from '../server/utils/migrate'

let db: Database.Database
beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
})

describe('describeRequest', () => {
  it('records changes, not reads', () => {
    expect(describeRequest('GET', '/api/invoices/12')).toBeNull()
    expect(describeRequest('POST', '/mcp')).toBeNull()
    expect(describeRequest('post', '/api/invoices/12/send?x=1')).toEqual({
      action: 'POST /api/invoices/:id/send',
      target: '/api/invoices/12/send'
    })
    expect(describeRequest('DELETE', '/api/team/users/3/')).toEqual({
      action: 'DELETE /api/team/users/:id',
      target: '/api/team/users/3'
    })
  })

  it('leaves out what has its own entry or changes nothing', () => {
    expect(describeRequest('POST', '/api/auth/login')).toBeNull()
    expect(describeRequest('POST', '/api/email/preview')).toBeNull()
    expect(describeRequest('POST', '/api/assistant/chat')).toBeNull()
  })

  it('never keeps a secret that travels in the address', () => {
    const token = 'a3f9c2e1b7d84f6a9c0e5b2d1f8a7c6e3b4d5f6a7b8c9d0e1f2a3b4c5d6e7f80'
    expect(describeRequest('POST', `/api/invite/${token}`)).toEqual({
      action: 'POST /api/invite/:value',
      target: '/api/invite/…'
    })
    expect(JSON.stringify(describeRequest('DELETE', '/api/x/Some%20Name.pdf'))).not.toContain(
      'Some'
    )
    // A number too long to be one of our ids is treated the same way.
    expect(describeRequest('PUT', '/api/x/12345678901234567890')?.target).toBe('/api/x/…')
  })
})

describe('the history', () => {
  beforeEach(() => {
    recordAudit(db, {
      userId: 1,
      actor: 'eli',
      action: 'POST /api/customers',
      target: '/api/customers',
      ip: '10.0.0.1'
    })
    recordAudit(db, {
      userId: 2,
      actor: 'anna@example.com',
      action: 'DELETE /api/invoices/:id',
      target: '/api/invoices/7',
      status: 403,
      ip: '10.0.0.2'
    })
    recordAudit(db, {
      actor: 'not signed in',
      action: 'auth.login-failed',
      target: '50%_off',
      status: 401
    })
  })

  it('lists the newest first and pages with a cursor', () => {
    const all = listAudit(db)
    expect(all.map((r) => r.action)).toEqual([
      'auth.login-failed',
      'DELETE /api/invoices/:id',
      'POST /api/customers'
    ])
    const page = listAudit(db, { limit: 2 })
    expect(listAudit(db, { before: page.at(-1)!.id }).map((r) => r.actor)).toEqual(['eli'])
  })

  it('filters by text, account and outcome', () => {
    expect(listAudit(db, { q: 'anna' }).length).toBe(1)
    expect(listAudit(db, { q: '10.0.0.1' }).map((r) => r.actor)).toEqual(['eli'])
    expect(listAudit(db, { userId: 2 }).map((r) => r.status)).toEqual([403])
    expect(listAudit(db, { refusedOnly: true }).length).toBe(2)
    // Typed text is matched literally: % and _ are not wildcards.
    expect(listAudit(db, { q: '%' }).map((r) => r.target)).toEqual(['50%_off'])
    expect(listAudit(db, { q: '50_' }).length).toBe(0)
  })

  it('outlives the account it names, and is pruned after two years', () => {
    db.prepare(
      "INSERT INTO users (id, username, role, status) VALUES (2, 'anna@example.com', 'member', 'active')"
    ).run()
    db.prepare('DELETE FROM users WHERE id = 2').run()
    expect(listAudit(db, { q: 'anna' }).length).toBe(1)

    db.prepare("UPDATE audit_log SET at = datetime('now', '-731 days') WHERE actor = 'eli'").run()
    expect(pruneAudit(db)).toBe(1)
    expect(listAudit(db).length).toBe(2)
  })

  it('caps what one entry can hold', () => {
    recordAudit(db, { actor: 'x'.repeat(5000), action: 'y'.repeat(5000), target: 'z'.repeat(5000) })
    const row = listAudit(db, { limit: 1 })[0]!
    expect(row.actor.length + row.action.length + row.target.length).toBeLessThanOrEqual(700)
  })
})

describe('shouldRecord', () => {
  it('keeps what a signed-in account did, was refused, or may have half done', () => {
    for (const status of [200, 204, 302, 403, 499, 500, 502]) {
      expect(shouldRecord(status, true), String(status)).toBe(true)
    }
    for (const status of [400, 401, 404, 409, 422, 429]) {
      expect(shouldRecord(status, true), String(status)).toBe(false)
    }
  })

  it('keeps nothing an anonymous client can produce at will', () => {
    expect(shouldRecord(200, false)).toBe(true)
    for (const status of [400, 401, 403, 404, 429, 499, 500]) {
      expect(shouldRecord(status, false), String(status)).toBe(false)
    }
  })
})

describe('stampCreator', () => {
  it('remembers who wrote a document, and forgets them with the account', () => {
    db.prepare(
      "INSERT INTO users (id, username, role, status) VALUES (5, 'anna', 'member', 'active')"
    ).run()
    const customer = db.prepare("INSERT INTO customers (name) VALUES ('Muster AG')").run()
    const { lastInsertRowid } = db
      .prepare(
        "INSERT INTO quotes (customer_id, number, title, issue_date, valid_until) VALUES (?, '', '', '2026-01-01', '2026-01-31')"
      )
      .run(customer.lastInsertRowid)
    stampCreator(db, 'quotes', lastInsertRowid, 5)
    expect(db.prepare('SELECT created_by FROM quotes').get()).toEqual({ created_by: 5 })
    // Not one of the stamped tables: nothing happens, nothing is built from it.
    stampCreator(db, 'users; DROP TABLE quotes', lastInsertRowid, 5)
    stampCreator(db, 'quotes', lastInsertRowid, undefined)
    db.prepare('DELETE FROM users WHERE id = 5').run()
    expect(db.prepare('SELECT created_by FROM quotes').get()).toEqual({ created_by: null })
  })
})

describe('recordPendingRestore', () => {
  it('turns the note a restore left beside the database into an entry, once', () => {
    const dir = mkdtempSync(join(tmpdir(), 'chohle-audit-'))
    const file = new Database(join(dir, 'chohle.db'))
    try {
      runMigrations(file)
      recordPendingRestore(file)
      expect(file.prepare('SELECT COUNT(*) n FROM audit_log').get()).toEqual({ n: 0 })

      writeFileSync(join(dir, 'chohle.db.restored'), 'chohle-2026-12-01\n')
      recordPendingRestore(file)
      recordPendingRestore(file)
      expect(file.prepare('SELECT actor, action, target FROM audit_log').all()).toEqual([
        { actor: 'command line', action: 'cli.backup-restore', target: 'chohle-2026-12-01' }
      ])
      expect(existsSync(join(dir, 'chohle.db.restored'))).toBe(false)
    } finally {
      file.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
