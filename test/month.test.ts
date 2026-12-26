import { describe, expect, it } from 'vitest'
import { isNearMonth } from '../server/utils/month'

describe('isNearMonth', () => {
  const now = new Date('2026-06-15')

  it('accepts months around this year', () => {
    expect(isNearMonth('2026-06', now)).toBe(true)
    expect(isNearMonth('2016-01', now)).toBe(true)
    expect(isNearMonth('2036-12', now)).toBe(true)
  })

  it('refuses a month that does not exist and a year far away', () => {
    expect(isNearMonth('2026-13', now)).toBe(false)
    expect(isNearMonth('2026-00', now)).toBe(false)
    expect(isNearMonth('9999-01', now)).toBe(false)
    expect(isNearMonth('1900-01', now)).toBe(false)
    expect(isNearMonth('2026-6', now)).toBe(false)
  })
})
