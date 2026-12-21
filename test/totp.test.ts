import { describe, expect, it } from 'vitest'
import {
  base32Decode,
  base32Encode,
  newTotpSecret,
  otpauthUri,
  totpCode,
  totpStep,
  verifyTotp
} from '../server/utils/totp'

// RFC 6238, appendix B: the ASCII secret "12345678901234567890" with SHA-1.
const RFC_SECRET = base32Encode(Buffer.from('12345678901234567890'))

describe('totp', () => {
  it('matches the RFC 6238 test vectors (last six digits)', () => {
    expect(totpCode(RFC_SECRET, totpStep(59_000))).toBe('287082')
    expect(totpCode(RFC_SECRET, totpStep(1111111109_000))).toBe('081804')
    expect(totpCode(RFC_SECRET, totpStep(1234567890_000))).toBe('005924')
    expect(totpCode(RFC_SECRET, totpStep(20000000000_000))).toBe('353130')
  })

  it('round-trips base32', () => {
    expect(RFC_SECRET).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ')
    expect(base32Decode(RFC_SECRET).toString()).toBe('12345678901234567890')
    expect(newTotpSecret()).toMatch(/^[A-Z2-7]{32}$/)
    expect(() => base32Decode('not base32!')).toThrow()
  })

  it('accepts the current code and its neighbours, nothing further away', () => {
    const now = 1_700_000_000_000
    const step = totpStep(now)
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step), 0, now)).toBe(step)
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step - 1), 0, now)).toBe(step - 1)
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step + 1), 0, now)).toBe(step + 1)
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step - 2), 0, now)).toBeNull()
    expect(
      verifyTotp(
        RFC_SECRET,
        ` ${totpCode(RFC_SECRET, step).slice(0, 3)} ${totpCode(RFC_SECRET, step).slice(3)}`,
        0,
        now
      )
    ).toBe(step)
  })

  it('refuses a code that was already used, and malformed input', () => {
    const now = 1_700_000_000_000
    const step = totpStep(now)
    const code = totpCode(RFC_SECRET, step)
    expect(verifyTotp(RFC_SECRET, code, step, now)).toBeNull()
    expect(verifyTotp(RFC_SECRET, '12345', 0, now)).toBeNull()
    expect(verifyTotp(RFC_SECRET, 'abcdef', 0, now)).toBeNull()
  })

  it('builds the link an authenticator app reads', () => {
    expect(otpauthUri('chohle', 'anna@example.com', 'ABC')).toBe(
      'otpauth://totp/chohle%3Aanna%40example.com?secret=ABC&issuer=chohle&algorithm=SHA1&digits=6&period=30'
    )
  })
})
