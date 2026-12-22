import { describe, expect, it } from 'vitest'
import { businessDay } from '../server/utils/businessDay'

describe('businessDay', () => {
  it('is the Swiss date, also in the hours UTC is still on the day before', () => {
    // 00:30 in Zurich, winter and summer time.
    expect(businessDay(new Date('2026-03-10T23:30:00Z'))).toBe('2026-03-11')
    expect(businessDay(new Date('2026-07-10T22:30:00Z'))).toBe('2026-07-11')
    expect(businessDay(new Date('2026-03-10T12:00:00Z'))).toBe('2026-03-10')
    expect(businessDay(new Date('2026-12-31T23:00:00Z'))).toBe('2027-01-01')
  })
})
