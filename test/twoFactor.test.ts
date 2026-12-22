import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runMigrations } from '../server/utils/migrate'
import { rotateStoredSecrets } from '../server/utils/secretRotation'
import { totpCode, totpStep } from '../server/utils/totp'
import {
  beginTwoFactor,
  checkTwoFactor,
  confirmTwoFactor,
  disableTwoFactor,
  recoveryCodesLeft,
  setTwoFactorRequired,
  twoFactorEnabled,
  twoFactorRequired
} from '../server/utils/twoFactor'

let db: Database.Database
const now = () => totpCode(secret, totpStep())
// A six-digit code that is certainly wrong. The steps two either side are
// excluded as well, so the clock moving on during the test changes nothing;
// six candidates against five excluded codes always leave one.
function wrongCode(): string {
  const valid = [-2, -1, 0, 1, 2].map((off) => totpCode(secret, totpStep() + off))
  return ['000000', '111111', '222222', '333333', '444444', '555555'].find(
    (c) => !valid.includes(c)
  )!
}

let secret = ''

// The clock stands still, so a code chosen as valid or wrong stays that way
// until it is checked.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(1_700_000_000_000)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  db.prepare(
    "INSERT INTO users (id, username, password_hash, role, status) VALUES (1, 'owner', 'h', 'admin', 'active')"
  ).run()
  secret = beginTwoFactor(db, 1)
})

describe('two-factor setup', () => {
  it('stores the secret encrypted and stays off until a code proves the app works', () => {
    const stored = db.prepare('SELECT totp_secret_enc AS s FROM users WHERE id = 1').get() as {
      s: string
    }
    expect(stored.s).not.toContain(secret)
    expect(twoFactorEnabled(db, 1)).toBe(false)
    expect(checkTwoFactor(db, 1, now())).toBe(false)
    expect(() => confirmTwoFactor(db, 1, wrongCode())).toThrow(/not right/)
    expect(twoFactorEnabled(db, 1)).toBe(false)
  })

  it('turns on with a valid code and hands out recovery codes once', () => {
    const codes = confirmTwoFactor(db, 1, now())
    expect(codes).toHaveLength(8)
    expect(new Set(codes).size).toBe(8)
    expect(codes[0]).toMatch(/^[0-9a-f]{5}-[0-9a-f]{5}$/)
    expect(twoFactorEnabled(db, 1)).toBe(true)
    expect(JSON.stringify(db.prepare('SELECT * FROM user_recovery_codes').all())).not.toContain(
      codes[0]!.replace('-', '')
    )
    expect(() => beginTwoFactor(db, 1)).toThrow(/already on/)
  })

  it('is covered by the key rotation pass', () => {
    confirmTwoFactor(db, 1, now())
    expect(rotateStoredSecrets(db)).toMatchObject({ checked: 1, failed: 0 })
  })
})

describe('two-factor sign-in', () => {
  let codes: string[]
  beforeEach(() => {
    // Confirm with the previous step's code so the current one is still unused.
    codes = confirmTwoFactor(db, 1, totpCode(secret, totpStep() - 1))
  })

  it('accepts a code from the app once', () => {
    const code = now()
    expect(checkTwoFactor(db, 1, code)).toBe(true)
    expect(checkTwoFactor(db, 1, code)).toBe(false)
    expect(checkTwoFactor(db, 1, wrongCode())).toBe(false)
  })

  it('accepts each recovery code once, however it is typed', () => {
    expect(checkTwoFactor(db, 1, ` ${codes[0]!.toUpperCase().replace('-', ' ')} `)).toBe(true)
    expect(checkTwoFactor(db, 1, codes[0]!)).toBe(false)
    expect(recoveryCodesLeft(db, 1)).toBe(7)
    // Nine candidates against eight issued codes always leave one.
    const unknown = [...'012345678']
      .map((d) => `${d.repeat(5)}-${d.repeat(5)}`)
      .find((c) => !codes.includes(c))!
    expect(checkTwoFactor(db, 1, unknown)).toBe(false)
  })

  it('forgets everything when switched off', () => {
    disableTwoFactor(db, 1)
    expect(twoFactorEnabled(db, 1)).toBe(false)
    expect(checkTwoFactor(db, 1, codes[1]!)).toBe(false)
    expect(recoveryCodesLeft(db, 1)).toBe(0)
    expect(db.prepare('SELECT totp_secret_enc AS s FROM users WHERE id = 1').get()).toEqual({
      s: null
    })
  })
})

describe('two-factor for everyone', () => {
  it('is a company-mode policy: stored, but applied only while the mode is on', () => {
    setTwoFactorRequired(db, true)
    vi.stubEnv('CHOHLE_TEAM', 'true')
    expect(twoFactorRequired(db)).toBe(true)
    // Without the Team tab nobody could lift it again.
    vi.stubEnv('CHOHLE_TEAM', 'false')
    expect(twoFactorRequired(db)).toBe(false)
  })
})
