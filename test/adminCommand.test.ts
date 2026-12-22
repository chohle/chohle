import Database from 'better-sqlite3'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Hash } from '@adonisjs/hash'
import { Scrypt } from '@adonisjs/hash/drivers/scrypt'
import { beforeEach, describe, expect, it } from 'vitest'
// @ts-expect-error a plain script, no types
import {
  checkPassword,
  createAdmin,
  hashPassword,
  parseArgs,
  restoreBackup
} from '../scripts/chohle.mjs'
import { createBackup } from '../server/utils/backup'
import { runMigrations } from '../server/utils/migrate'

let db: Database.Database
const row = (username: string) =>
  db.prepare('SELECT * FROM users WHERE username = ?').get(username) as Record<string, unknown>

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
})

describe('chohle admin:create', () => {
  it('creates an active admin', () => {
    expect(createAdmin(db, { username: 'eli', passwordHash: 'h1' })).toBe('created')
    expect(row('eli')).toMatchObject({ role: 'admin', status: 'active', password_hash: 'h1' })
    // The admin's history says where the account came from.
    expect(db.prepare('SELECT actor, action, target FROM audit_log').all()).toEqual([
      { actor: 'command line', action: 'cli.admin-create', target: 'eli' }
    ])
  })

  it('hashes the way the app verifies at sign-in', async () => {
    const hash = await hashPassword('eli1234567')
    // The same check nuxt-auth-utils runs.
    expect(await new Hash(new Scrypt({})).verify(hash, 'eli1234567')).toBe(true)
    expect(await new Hash(new Scrypt({})).verify(hash, 'eli12345678')).toBe(false)
  })

  it('refuses a password with a line break, which nobody could type at sign-in', () => {
    expect(checkPassword('a-long-password')).toBe('a-long-password')
    expect(() => checkPassword('a-long-password\na-long-password')).toThrow(/single line/)
    expect(() => checkPassword('short')).toThrow(/at least 10/)
  })

  it('does not touch an existing account unless asked to', () => {
    createAdmin(db, { username: 'eli', passwordHash: 'h1' })
    expect(() => createAdmin(db, { username: 'ELI', passwordHash: 'h2' })).toThrow(/already exists/)
    expect(row('eli').password_hash).toBe('h1')
  })

  it('brings a locked-out account back with --reset', () => {
    createAdmin(db, { username: 'eli', passwordHash: 'h1' })
    const id = row('eli').id
    db.prepare(
      "UPDATE users SET role = 'member', status = 'disabled', totp_enabled = 1, totp_secret_enc = 'x' WHERE id = ?"
    ).run(id)
    db.prepare("INSERT INTO user_recovery_codes (user_id, code_hash) VALUES (?, 'c')").run(id)

    expect(createAdmin(db, { username: 'eli', passwordHash: 'h2', reset: true })).toBe('reset')
    expect(row('eli')).toMatchObject({
      role: 'admin',
      status: 'active',
      password_hash: 'h2',
      totp_enabled: 0,
      totp_secret_enc: null
    })
    expect(db.prepare('SELECT COUNT(*) AS n FROM user_recovery_codes').get()).toEqual({ n: 0 })
  })

  it('refuses a bad username and a database the app has not set up', () => {
    expect(() => createAdmin(db, { username: ' ', passwordHash: 'h' })).toThrow(/username/)
    expect(() => createAdmin(db, { username: 'two words', passwordHash: 'h' })).toThrow(/username/)
    const empty = new Database(':memory:')
    expect(() => createAdmin(empty, { username: 'eli', passwordHash: 'h' })).toThrow(
      /Start chohle once/
    )
  })

  it('reads options before "--" and takes everything after it as given', () => {
    expect(parseArgs(['admin:create', 'eli', '--reset'])).toEqual({
      flags: ['--reset'],
      operands: ['admin:create', 'eli']
    })
    expect(parseArgs(['admin:create', 'eli', '--reset', '--', '--long-password-123'])).toEqual({
      flags: ['--reset'],
      operands: ['admin:create', 'eli', '--long-password-123']
    })
    // Without the terminator it is an option, and an unknown one.
    expect(parseArgs(['admin:create', 'eli', '--long-password-123']).flags).toEqual([
      '--long-password-123'
    ])
  })
})

describe('chohle backup:restore', () => {
  it('puts the database and the uploads of a backup back, and keeps what it replaced', () => {
    const root = mkdtempSync(join(tmpdir(), 'chohle-restore-test-'))
    const database = join(root, 'chohle.db')
    const uploads = join(root, 'uploads')
    const backups = join(root, 'backups')
    mkdirSync(uploads)
    writeFileSync(join(uploads, 'receipt.pdf'), 'receipt')
    const live = new Database(database)
    live.pragma('journal_mode = WAL')
    live.exec("CREATE TABLE t (v TEXT); INSERT INTO t VALUES ('before')")
    // Made by the app's own backup code, so the two agree on the layout.
    const { name } = createBackup(live, { dir: backups, uploads, kind: 'nightly' })

    live.exec("INSERT INTO t VALUES ('a mistake')")
    rmSync(join(uploads, 'receipt.pdf'))
    writeFileSync(join(uploads, 'newer.pdf'), 'added later')
    // Not closed: a stopped server leaves its latest changes in the
    // write-ahead log, exactly like this.
    expect(existsSync(database + '-wal')).toBe(true)

    const { replaced } = restoreBackup({ database, uploads, backups, name })
    // The copy that was replaced still has everything, the mistake included.
    const kept = new Database(replaced, { readonly: true })
    expect(kept.prepare('SELECT v FROM t ORDER BY rowid').all()).toEqual([
      { v: 'before' },
      { v: 'a mistake' }
    ])
    kept.close()
    live.close()
    const restored = new Database(database, { readonly: true })
    expect(restored.prepare('SELECT v FROM t').all()).toEqual([{ v: 'before' }])
    restored.close()
    expect(readFileSync(join(uploads, 'receipt.pdf'), 'utf8')).toBe('receipt')
    expect(existsSync(join(uploads, 'newer.pdf'))).toBe(true)
    expect(replaced && existsSync(replaced)).toBe(true)
    expect(existsSync(database + '-wal')).toBe(false)

    // A second restore in the same second keeps the first kept copy.
    const now = new Date('2026-05-01T10:00:00Z')
    const first = restoreBackup({ database, uploads, backups, name, now }).replaced
    const second = restoreBackup({ database, uploads, backups, name, now }).replaced
    expect(second).not.toBe(first)
    expect(existsSync(first) && existsSync(second)).toBe(true)

    // A backup that cannot be copied leaves the database where it was.
    renameSync(join(backups, name, 'chohle.db'), join(backups, name, 'aside'))
    mkdirSync(join(backups, name, 'chohle.db'))
    expect(() => restoreBackup({ database, uploads, backups, name })).toThrow(/Nothing was changed/)
    const still = new Database(database, { readonly: true })
    expect(still.prepare('SELECT v FROM t').all()).toEqual([{ v: 'before' }])
    still.close()

    expect(() => restoreBackup({ database, uploads, backups, name: '../etc' })).toThrow(/No backup/)
    expect(() =>
      restoreBackup({ database, uploads, backups, name: '2020-01-01_000000_nightly' })
    ).toThrow(/No backup/)
    rmSync(root, { recursive: true, force: true })
  })
})
