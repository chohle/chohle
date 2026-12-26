// In-memory brute-force brake for the login endpoint. Single process, single
// owner: a Map is enough and resets on restart. After FREE_ATTEMPTS failures
// from one client the wait doubles with every further failure, up to MAX_LOCK.
// Wrong two-factor codes are also counted per account (key "code:<id>"), from
// whatever address they come: six digits can be guessed from many addresses.
// Wrong passwords are not, or anyone could keep an account locked by name.
const FREE_ATTEMPTS = 5
const BASE_LOCK_MS = 30_000
const MAX_LOCK_MS = 15 * 60_000
const FORGET_AFTER_MS = 60 * 60_000
const MAX_TRACKED = 10_000

interface Entry {
  fails: number
  lockedUntil: number
  lastFail: number
}

const attempts = new Map<string, Entry>()

function prune(now: number) {
  if (attempts.size < MAX_TRACKED) return
  for (const [key, e] of attempts) {
    if (now - e.lastFail > FORGET_AFTER_MS) attempts.delete(key)
  }
  // Still full of fresh entries (a flood from many addresses): drop the oldest.
  if (attempts.size >= MAX_TRACKED) {
    const oldest = [...attempts.entries()].sort((a, b) => a[1].lastFail - b[1].lastFail)
    for (const [key] of oldest.slice(0, MAX_TRACKED / 10)) attempts.delete(key)
  }
}

/** Seconds the client still has to wait, or 0 when it may try now. */
export function loginRetryAfter(key: string, now = Date.now()): number {
  const e = attempts.get(key)
  if (!e) return 0
  if (now - e.lastFail > FORGET_AFTER_MS) {
    attempts.delete(key)
    return 0
  }
  return e.lockedUntil > now ? Math.ceil((e.lockedUntil - now) / 1000) : 0
}

export function recordLoginFailure(key: string, now = Date.now()): void {
  prune(now)
  const e = attempts.get(key) ?? { fails: 0, lockedUntil: 0, lastFail: now }
  e.fails += 1
  e.lastFail = now
  if (e.fails >= FREE_ATTEMPTS) {
    e.lockedUntil = now + Math.min(BASE_LOCK_MS * 2 ** (e.fails - FREE_ATTEMPTS), MAX_LOCK_MS)
  }
  attempts.set(key, e)
}

/**
 * Forget the failures of `key` after a successful sign-in. With `part` (the
 * same client trying one account), only that account's share is taken off the
 * client's count: signing in to an account of one's own must not wipe the
 * failures collected while guessing at someone else's.
 */
export function clearLoginFailures(key: string, part?: string): void {
  if (!part) {
    attempts.delete(key)
    return
  }
  const share = attempts.get(part)?.fails ?? 0
  attempts.delete(part)
  const e = attempts.get(key)
  if (!e) return
  e.fails -= share
  if (e.fails <= 0) attempts.delete(key)
  else if (e.fails < FREE_ATTEMPTS) e.lockedUntil = 0
}

const queues = new Map<string, Promise<unknown>>()

/**
 * Runs the sign-in attempts of one client one after the other. Checking a
 * password takes a moment; a burst sent at once would otherwise all pass the
 * lock before the first failure is counted.
 */
export function oneAtATime<T>(key: string, attempt: () => Promise<T>): Promise<T> {
  const run = (queues.get(key) ?? Promise.resolve()).then(attempt, attempt)
  const tail = run.catch(() => {})
  queues.set(key, tail)
  void tail.then(() => {
    if (queues.get(key) === tail) queues.delete(key)
  })
  return run
}

/** Test hook. */
export function resetLoginThrottle(): void {
  attempts.clear()
}
