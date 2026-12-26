import { describe, expect, it } from 'vitest'
import { extractEmail } from '../server/utils/triage'

describe('extractEmail', () => {
  it('reads the address out of a From header', () => {
    expect(extractEmail('Thomas <thomas@acme.ch>')).toBe('thomas@acme.ch')
    expect(extractEmail(' thomas@acme.ch ')).toBe('thomas@acme.ch')
    expect(extractEmail('thomas@acme.ch (Thomas Muster)')).toBe('thomas@acme.ch')
    expect(extractEmail('<<thomas@acme.ch>')).toBe('thomas@acme.ch')
  })

  it('gives nothing for no address, and for one too long to be real', () => {
    expect(extractEmail(null)).toBeNull()
    expect(extractEmail('Thomas')).toBeNull()
    expect(extractEmail(`${'a'.repeat(320)}@acme.ch`)).toBeNull()
  })

  it('stays fast on a header that is one long run of "<"', () => {
    const started = Date.now()
    extractEmail('<'.repeat(300_000))
    expect(Date.now() - started).toBeLessThan(1000)
  })
})
