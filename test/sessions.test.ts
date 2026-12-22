import Database from 'better-sqlite3'
import { beforeEach, describe, expect, it } from 'vitest'
import { runMigrations } from '../server/utils/migrate'
import {
  describeAgent,
  endOtherSessions,
  endSession,
  endSessionByToken,
  listSessions,
  openSession,
  pruneSessions,
  rotateSession,
  startSession
} from '../server/utils/sessions'

const CHROME_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const FIREFOX_WIN =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0'

let db: Database.Database
beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  db.prepare(
    "INSERT INTO users (id, username, role, status) VALUES (1, 'eli', 'admin', 'active'), (2, 'anna', 'member', 'active')"
  ).run()
})

describe('describeAgent', () => {
  it('names browser and system, and never fails on junk', () => {
    expect(describeAgent(CHROME_MAC)).toBe('Chrome on macOS')
    expect(describeAgent(FIREFOX_WIN)).toBe('Firefox on Windows')
    expect(
      describeAgent(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
      )
    ).toBe('Safari on iOS')
    expect(
      describeAgent('Mozilla/5.0 (X11; Linux x86_64) Chrome/131.0 Safari/537.36 Edg/131.0')
    ).toBe('Edge on Linux')
    expect(describeAgent('curl/8.7.1')).toBe('Unknown device')
    expect(describeAgent(undefined)).toBe('Unknown device')
  })
})

describe('describeAgent on iOS', () => {
  const ios = (name: string) =>
    `Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${name} Mobile/15E148 Safari/604.1`
  it('tells the browsers apart, which all carry Safari in their name there', () => {
    expect(describeAgent(ios('CriOS/131.0.6778.73'))).toBe('Chrome on iOS')
    expect(describeAgent(ios('FxiOS/133.0'))).toBe('Firefox on iOS')
    expect(describeAgent(ios('EdgiOS/131.0'))).toBe('Edge on iOS')
    expect(describeAgent(ios('Version/18.1'))).toBe('Safari on iOS')
  })
})

describe('rotateSession', () => {
  it('keeps the session and makes the old secret worthless', () => {
    const first = startSession(db, 1, { ip: '1.1.1.1', userAgent: CHROME_MAC })
    const sid = rotateSession(db, first.id)
    expect(sid).not.toBe(first.sid)
    expect(openSession(db, 1, first.sid)).toBeUndefined()
    expect(openSession(db, 1, sid)).toEqual({ id: first.id })
    // Signing out with the old cookie no longer ends it.
    endSessionByToken(db, first.sid)
    expect(openSession(db, 1, sid)).toEqual({ id: first.id })
  })
})

describe('sessions', () => {
  it('accepts a cookie only while its session is open, and only for its user', () => {
    const { sid, id } = startSession(db, 1, { ip: '10.0.0.1', userAgent: CHROME_MAC })
    expect(openSession(db, 1, sid)).toEqual({ id })
    expect(openSession(db, 2, sid)).toBeUndefined()
    expect(openSession(db, 1, 'something else')).toBeUndefined()
    expect(openSession(db, 1, undefined)).toBeUndefined()
    // The secret itself is not stored.
    expect(JSON.stringify(db.prepare('SELECT * FROM user_sessions').all())).not.toContain(sid)

    expect(endSession(db, 2, id)).toBe(false)
    expect(endSession(db, 1, id)).toBe(true)
    expect(openSession(db, 1, sid)).toBeUndefined()
  })

  it('flags a device this account has not used before, but not the first one', () => {
    expect(startSession(db, 1, { ip: '1.1.1.1', userAgent: CHROME_MAC }).newDevice).toBe(false)
    expect(startSession(db, 1, { ip: '1.1.1.1', userAgent: CHROME_MAC }).newDevice).toBe(false)
    expect(startSession(db, 1, { ip: '2.2.2.2', userAgent: FIREFOX_WIN }).newDevice).toBe(true)
    expect(startSession(db, 1, { ip: '2.2.2.2', userAgent: FIREFOX_WIN }).newDevice).toBe(false)
    // Another account's history says nothing about this one.
    expect(startSession(db, 2, { ip: '2.2.2.2', userAgent: FIREFOX_WIN }).newDevice).toBe(false)
  })

  it('lists them, ends the others, and signs out by cookie', () => {
    const a = startSession(db, 1, { ip: '1.1.1.1', userAgent: CHROME_MAC })
    const b = startSession(db, 1, { ip: '2.2.2.2', userAgent: FIREFOX_WIN })
    const other = startSession(db, 2, { ip: '3.3.3.3', userAgent: CHROME_MAC })
    expect(listSessions(db, 1).map((s) => [s.device, s.ip])).toEqual([
      ['Firefox on Windows', '2.2.2.2'],
      ['Chrome on macOS', '1.1.1.1']
    ])

    expect(endOtherSessions(db, 1, a.id)).toBe(1)
    expect(openSession(db, 1, a.sid)).toBeTruthy()
    expect(openSession(db, 1, b.sid)).toBeUndefined()
    expect(openSession(db, 2, other.sid)).toBeTruthy()

    endSessionByToken(db, a.sid)
    expect(listSessions(db, 1)).toEqual([])
    expect(endOtherSessions(db, 2, null)).toBe(1)
  })

  it('drops sessions unused for 30 days, also when their cookie shows up again', () => {
    const fresh = startSession(db, 1, { ip: '1.1.1.1', userAgent: CHROME_MAC })
    const stale = startSession(db, 1, { ip: '1.1.1.1', userAgent: CHROME_MAC })
    const gone = startSession(db, 1, { ip: '1.1.1.1', userAgent: CHROME_MAC })
    db.prepare(
      "UPDATE user_sessions SET last_seen_at = datetime('now', '-31 days') WHERE id IN (?, ?)"
    ).run(stale.id, gone.id)
    expect(openSession(db, 1, stale.sid)).toBeUndefined()
    expect(pruneSessions(db)).toBe(1)
    expect(listSessions(db, 1).map((s) => s.id)).toEqual([fresh.id])
  })

  it('go with the account', () => {
    startSession(db, 2, { ip: '1.1.1.1', userAgent: CHROME_MAC })
    db.prepare('DELETE FROM users WHERE id = 2').run()
    expect(db.prepare('SELECT COUNT(*) AS n FROM user_sessions').get()).toEqual({ n: 0 })
    expect(db.prepare('SELECT COUNT(*) AS n FROM user_devices').get()).toEqual({ n: 0 })
  })
})
