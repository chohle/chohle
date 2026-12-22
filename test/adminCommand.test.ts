import Database from 'better-sqlite3'
import { Hash } from '@adonisjs/hash'
import { Scrypt } from '@adonisjs/hash/drivers/scrypt'
import { beforeEach, describe, expect, it } from 'vitest'
// @ts-expect-error a plain script, no types
import { createAdmin, hashPassword, parseArgs } from '../scripts/chohle.mjs'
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
  })

  it('hashes the way the app verifies at sign-in', async () => {
    const hash = await hashPassword('eli1234567')
    // The same check nuxt-auth-utils runs.
    expect(await new Hash(new Scrypt({})).verify(hash, 'eli1234567')).toBe(true)
    expect(await new Hash(new Scrypt({})).verify(hash, 'eli12345678')).toBe(false)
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
