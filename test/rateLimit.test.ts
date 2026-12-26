import { describe, expect, it } from 'vitest'
import { addressKey, isPrivateAddress, resolveClientAddress } from '../server/utils/clientAddress'
import { RATE_LIMIT_RULES, RateLimiter, rateLimitRuleFor } from '../server/utils/rateLimit'

const rule = { name: 't', limit: 5, windowMs: 60_000 }
// Start of a window, so elapsed time within it is easy to read.
const T0 = 60_000 * 1000

describe('rate limiter', () => {
  it('allows up to the limit, then refuses with a wait', () => {
    const rl = new RateLimiter()
    for (let i = 0; i < 5; i++) expect(rl.hit('a', rule, T0 + i).allowed).toBe(true)
    const refused = rl.hit('a', rule, T0 + 10_000)
    expect(refused.allowed).toBe(false)
    // The rest of this window, plus a moment for the count to start sliding.
    expect(refused.retryAfter).toBe(51)
    expect(rl.hit('a', rule, T0 + 10_000 + 51_000).allowed).toBe(true)
  })

  it('counts clients and rules separately', () => {
    const rl = new RateLimiter()
    for (let i = 0; i < 5; i++) rl.hit('a', rule, T0)
    expect(rl.hit('a', rule, T0).allowed).toBe(false)
    expect(rl.hit('b', rule, T0).allowed).toBe(true)
    expect(rl.hit('a', { ...rule, name: 'other' }, T0).allowed).toBe(true)
  })

  it('does not hand out a fresh allowance at the window boundary', () => {
    const rl = new RateLimiter()
    for (let i = 0; i < 5; i++) rl.hit('a', rule, T0 + 59_000)
    // One second into the next window almost all of the burst still counts:
    // a sliver has slid out, enough for one request, not for another five.
    const allowed = [0, 1, 2, 3, 4].filter((i) => rl.hit('a', rule, T0 + 61_000 + i).allowed)
    expect(allowed).toHaveLength(1)
  })

  it('a refused client is let in again after the wait it was given', () => {
    const rl = new RateLimiter()
    for (let i = 0; i < 5; i++) rl.hit('a', rule, T0 + 59_000)
    const at = T0 + 61_000
    rl.hit('a', rule, at)
    const refused = rl.hit('a', rule, at)
    expect(refused.allowed).toBe(false)
    expect(refused.retryAfter).toBeLessThan(60)
    expect(rl.hit('a', rule, at + refused.retryAfter * 1000).allowed).toBe(true)
  })

  it('forgets a client after a quiet window', () => {
    const rl = new RateLimiter()
    for (let i = 0; i < 5; i++) rl.hit('a', rule, T0)
    expect(rl.hit('a', rule, T0 + 120_000).allowed).toBe(true)
  })

  it('stays within its memory bound under a flood of addresses', () => {
    const rl = new RateLimiter(100)
    for (let i = 0; i < 1000; i++) rl.hit(`client-${i}`, rule, T0)
    expect(rl.size).toBeLessThanOrEqual(100)
  })
})

describe('rate limit rules', () => {
  it('picks the strictest fitting rule', () => {
    expect(rateLimitRuleFor('POST', '/api/auth/login')).toBe(RATE_LIMIT_RULES.login)
    expect(rateLimitRuleFor('POST', '/api/auth/login/')).toBe(RATE_LIMIT_RULES.login)
    expect(rateLimitRuleFor('POST', '/api/auth/login///')).toBe(RATE_LIMIT_RULES.login)
    // A long run of slashes inside the path must not make the lookup slow.
    const started = Date.now()
    rateLimitRuleFor('GET', `${'/'.repeat(200_000)}x`)
    expect(Date.now() - started).toBeLessThan(1000)
    expect(rateLimitRuleFor('POST', '/api/auth/change-password')).toBe(RATE_LIMIT_RULES.auth)
    expect(rateLimitRuleFor('POST', '/api/team/users')).toBe(RATE_LIMIT_RULES.mail)
    expect(rateLimitRuleFor('POST', '/api/team/users/3/invite')).toBe(RATE_LIMIT_RULES.mail)
    expect(rateLimitRuleFor('PATCH', '/api/team/users/3')).toBe(RATE_LIMIT_RULES.write)
    expect(rateLimitRuleFor('GET', '/api/auth/gmail/callback?code=x')).toBe(RATE_LIMIT_RULES.auth)
    expect(rateLimitRuleFor('POST', '/api/assistant/chat')).toBe(RATE_LIMIT_RULES.assistant)
    expect(rateLimitRuleFor('POST', '/api/invoices/12/send')).toBe(RATE_LIMIT_RULES.mail)
    expect(rateLimitRuleFor('POST', '/api/quotes/3/send')).toBe(RATE_LIMIT_RULES.mail)
    expect(rateLimitRuleFor('POST', '/api/letters/7/post')).toBe(RATE_LIMIT_RULES.mail)
    expect(rateLimitRuleFor('POST', '/api/letters/7/post/price')).toBe(RATE_LIMIT_RULES.heavy)
    expect(rateLimitRuleFor('POST', '/api/bank/import')).toBe(RATE_LIMIT_RULES.heavy)
    expect(rateLimitRuleFor('POST', '/api/expenses/4/attachments')).toBe(RATE_LIMIT_RULES.heavy)
    expect(rateLimitRuleFor('POST', '/api/quotes/4/documents/upload')).toBe(RATE_LIMIT_RULES.heavy)
    // Any id spelling the handlers accept stays in the strict bucket.
    expect(rateLimitRuleFor('POST', '/api/invoices/12.0/send')).toBe(RATE_LIMIT_RULES.mail)
    expect(rateLimitRuleFor('POST', '/api/invoices/0xC/remind')).toBe(RATE_LIMIT_RULES.mail)
    expect(rateLimitRuleFor('POST', '/api/customers')).toBe(RATE_LIMIT_RULES.write)
    expect(rateLimitRuleFor('GET', '/api/customers')).toBe(RATE_LIMIT_RULES.read)
    expect(rateLimitRuleFor('GET', '/invoices')).toBe(RATE_LIMIT_RULES.read)
  })

  it('leaves static build assets alone', () => {
    expect(rateLimitRuleFor('GET', '/_nuxt/entry.abc123.js')).toBeNull()
  })
})

describe('client address', () => {
  it('recognises private and public addresses', () => {
    for (const a of ['127.0.0.1', '10.1.2.3', '172.18.0.5', '192.168.1.9', '::1', 'fd00::1']) {
      expect(isPrivateAddress(a)).toBe(true)
    }
    for (const a of ['8.8.8.8', '172.32.0.1', '2001:db8::1', 'nonsense']) {
      expect(isPrivateAddress(a)).toBe(false)
    }
  })

  it('ignores the header unless told there is a proxy', () => {
    expect(resolveClientAddress('172.18.0.2', '203.0.113.7')).toBe('172.18.0.2')
    expect(resolveClientAddress('172.18.0.2', '203.0.113.7', 0)).toBe('172.18.0.2')
  })

  it('uses the proxy-written end of X-Forwarded-For behind one proxy', () => {
    expect(resolveClientAddress('172.18.0.2', '203.0.113.7', 1)).toBe('203.0.113.7')
    // A client-supplied entry further left is ignored.
    expect(resolveClientAddress('::ffff:172.18.0.2', '1.2.3.4, 203.0.113.7', 1)).toBe('203.0.113.7')
  })

  it('ignores the header when the peer is not a private address', () => {
    expect(resolveClientAddress('198.51.100.4', '1.2.3.4', 1)).toBe('198.51.100.4')
  })

  it('reads further left only when told how many proxies there are', () => {
    expect(resolveClientAddress('10.0.0.2', '203.0.113.7, 104.16.0.1', 2)).toBe('203.0.113.7')
    expect(resolveClientAddress('10.0.0.2', '203.0.113.7', 2)).toBe('203.0.113.7')
  })

  it('falls back to the peer for a malformed header, and is empty without a peer', () => {
    expect(resolveClientAddress('127.0.0.1', 'not-an-ip', 1)).toBe('127.0.0.1')
    expect(resolveClientAddress(undefined, '203.0.113.7', 1)).toBe('')
  })
})

describe('addressKey', () => {
  it('counts an IPv6 client by its /64 and an IPv4 client by its address', () => {
    expect(addressKey('203.0.113.7')).toBe('203.0.113.7')
    expect(addressKey('2001:db8:1:2:aaaa:bbbb:cccc:dddd')).toBe('2001:db8:1:2::/64')
    expect(addressKey('2001:db8:1:2::1')).toBe('2001:db8:1:2::/64')
    expect(addressKey('2001:db8::1')).toBe('2001:db8:0:0::/64')
    expect(addressKey('2001:0db8:0001:0002:0:0:0:9')).toBe('2001:db8:1:2::/64')
    expect(addressKey('')).toBe('')
  })
})
