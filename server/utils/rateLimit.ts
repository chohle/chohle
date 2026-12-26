// Request rate limiting, in memory: one process serves one owner, so there is
// nothing to share between instances and a restart simply starts fresh.
//
// Each client address gets a counter per rule. The count is a sliding window
// estimated from two fixed windows (this one, plus the share of the previous
// one that still overlaps), which costs two numbers per client instead of a
// timestamp per request.
import { withoutTrailingSlashes } from '../../shared/utils/path'

export interface RateLimitRule {
  name: string
  /** Requests allowed per window. */
  limit: number
  windowMs: number
}

export interface RateLimitVerdict {
  allowed: boolean
  remaining: number
  /** Seconds until a refused client may try again; 0 when allowed. */
  retryAfter: number
}

interface Counter {
  windowMs: number
  windowStart: number
  current: number
  previous: number
}

const MINUTE = 60_000
/** Upper bound on tracked clients, so a flood of addresses cannot eat memory. */
const MAX_TRACKED = 20_000

export const RATE_LIMIT_RULES = {
  // Every attempt costs a password hash, right or wrong.
  login: { name: 'login', limit: 10, windowMs: MINUTE },
  // Password change, mailbox connect and the OAuth round trips.
  auth: { name: 'auth', limit: 30, windowMs: MINUTE },
  // An agent working through a task makes many small calls.
  mcp: { name: 'mcp', limit: 120, windowMs: MINUTE },
  // Each message is a model call.
  assistant: { name: 'assistant', limit: 30, windowMs: MINUTE },
  // Invoices, quotes and reminders going out by email.
  mail: { name: 'mail', limit: 20, windowMs: MINUTE },
  // Uploads, imports and syncs: the expensive writes.
  heavy: { name: 'heavy', limit: 30, windowMs: MINUTE },
  write: { name: 'write', limit: 240, windowMs: MINUTE },
  // Pages and API reads. A page load is a dozen or so requests.
  read: { name: 'read', limit: 900, windowMs: MINUTE }
} as const satisfies Record<string, RateLimitRule>

// The id segment is matched loosely on purpose: the handlers accept any
// spelling Number() reads as an integer ("7", "7.0", "0x7"), and none of them
// may slip into the general write allowance.
const HEAVY = [
  /^\/api\/uploads(\/|$)/,
  /^\/api\/attachments(\/|$)/,
  /^\/api\/expenses\/[^/]+\/attachments$/,
  /^\/api\/quotes\/[^/]+\/documents\/upload$/,
  /^\/api\/sender\/logo$/,
  /^\/api\/customers\/[^/]+\/logo$/,
  /^\/api\/bank\/import$/,
  // Uploads the letter to ePost for a quote.
  /^\/api\/letters\/[^/]+\/post\/price$/,
  /^\/api\/bank\/connection\/sync$/,
  /^\/api\/mailboxes\/[^/]+\/sync$/,
  /^\/api\/demo\/reset$/
]
const MAIL = [
  /^\/api\/invoices\/[^/]+\/(send|remind)$/,
  /^\/api\/quotes\/[^/]+\/send$/,
  /^\/api\/projects\/[^/]+\/emails$/,
  /^\/api\/team\/users$/,
  /^\/api\/team\/users\/[^/]+\/invite$/,
  /^\/api\/_dev\/test-mail$/,
  /^\/api\/letters\/[^/]+\/post$/
]

/** The rule a request falls under, or null for static build assets. */
export function rateLimitRuleFor(method: string, rawPath: string): RateLimitRule | null {
  const path = withoutTrailingSlashes(rawPath.split('?')[0] || '/') || '/'
  if (path.startsWith('/_nuxt/') || path.startsWith('/__nuxt')) return null
  const read = method === 'GET' || method === 'HEAD' || method === 'OPTIONS'

  if (path === '/api/auth/login') return RATE_LIMIT_RULES.login
  if (path === '/mcp') return RATE_LIMIT_RULES.mcp
  // Invitation links are guessable only in theory; keep it that way.
  if (path.startsWith('/api/auth/') || path.startsWith('/api/invite/')) return RATE_LIMIT_RULES.auth
  if (read) return RATE_LIMIT_RULES.read
  if (path.startsWith('/api/assistant/')) return RATE_LIMIT_RULES.assistant
  if (MAIL.some((re) => re.test(path))) return RATE_LIMIT_RULES.mail
  if (HEAVY.some((re) => re.test(path))) return RATE_LIMIT_RULES.heavy
  return RATE_LIMIT_RULES.write
}

export class RateLimiter {
  private counters = new Map<string, Counter>()

  constructor(private maxTracked = MAX_TRACKED) {}

  hit(client: string, rule: RateLimitRule, now = Date.now()): RateLimitVerdict {
    const key = `${rule.name}|${client}`
    const windowStart = now - (now % rule.windowMs)
    let c = this.counters.get(key)
    if (!c) {
      this.makeRoom(now)
      c = { windowMs: rule.windowMs, windowStart, current: 0, previous: 0 }
      this.counters.set(key, c)
    } else if (c.windowStart !== windowStart) {
      // Rolled into a new window; the old count only matters if it was the
      // window directly before this one.
      c.previous = windowStart - c.windowStart === rule.windowMs ? c.current : 0
      c.current = 0
      c.windowStart = windowStart
    }

    const elapsed = (now - windowStart) / rule.windowMs
    const used = c.previous * (1 - elapsed) + c.current
    if (used >= rule.limit) {
      // With room left in this window, the client is let back in once enough
      // of the previous window has slid out; otherwise at the next boundary.
      const freeAt =
        c.current < rule.limit && c.previous > 0
          ? windowStart + (1 - (rule.limit - c.current) / c.previous) * rule.windowMs
          : windowStart + rule.windowMs
      return {
        allowed: false,
        remaining: 0,
        // +1 ms: at exactly freeAt the estimate still equals the limit.
        retryAfter: Math.max(1, Math.ceil((freeAt - now + 1) / 1000))
      }
    }
    c.current += 1
    return {
      allowed: true,
      remaining: Math.max(0, Math.floor(rule.limit - used - 1)),
      retryAfter: 0
    }
  }

  /** Drops counters that can no longer affect a verdict; then the oldest ones. */
  private makeRoom(now: number) {
    if (this.counters.size < this.maxTracked) return
    for (const [key, c] of this.counters) {
      if (now - c.windowStart >= 2 * c.windowMs) this.counters.delete(key)
    }
    if (this.counters.size < this.maxTracked) return
    // Still full of live clients: a Map iterates in insertion order, so this
    // forgets the ones first seen longest ago.
    let drop = Math.ceil(this.maxTracked / 10)
    for (const key of this.counters.keys()) {
      if (drop-- <= 0) break
      this.counters.delete(key)
    }
  }

  get size(): number {
    return this.counters.size
  }

  reset(): void {
    this.counters.clear()
  }
}

export const rateLimiter = new RateLimiter()
