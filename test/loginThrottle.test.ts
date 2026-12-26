import { beforeEach, describe, expect, it } from 'vitest'
import {
  clearLoginFailures,
  oneAtATime,
  loginRetryAfter,
  recordLoginFailure,
  resetLoginThrottle
} from '../server/utils/loginThrottle'
import { isPlaceholderSecret } from '../server/utils/secretGuard'
import { passwordVersion } from '../server/utils/sessionVersion'
import { renderTemplate } from '../server/utils/reminders'

describe('login throttle', () => {
  beforeEach(() => resetLoginThrottle())

  it('allows a few mistakes without any wait', () => {
    for (let i = 0; i < 4; i++) recordLoginFailure('a', 1000)
    expect(loginRetryAfter('a', 1000)).toBe(0)
  })

  it('locks after the fifth failure and doubles the wait each time', () => {
    for (let i = 0; i < 5; i++) recordLoginFailure('a', 1000)
    expect(loginRetryAfter('a', 1000)).toBe(30)
    recordLoginFailure('a', 1000)
    expect(loginRetryAfter('a', 1000)).toBe(60)
    for (let i = 0; i < 20; i++) recordLoginFailure('a', 1000)
    expect(loginRetryAfter('a', 1000)).toBe(15 * 60)
  })

  it('tracks clients separately and releases the lock when time passes', () => {
    for (let i = 0; i < 5; i++) recordLoginFailure('a', 1000)
    expect(loginRetryAfter('b', 1000)).toBe(0)
    expect(loginRetryAfter('a', 1000 + 31_000)).toBe(0)
  })

  it('a successful login clears the count', () => {
    for (let i = 0; i < 5; i++) recordLoginFailure('a', 1000)
    clearLoginFailures('a')
    expect(loginRetryAfter('a', 1000)).toBe(0)
  })

  it('runs the attempts of one client one after the other', async () => {
    const order: string[] = []
    const attempt = (name: string, ms: number) => () =>
      new Promise<void>((resolve) =>
        setTimeout(() => {
          order.push(name)
          resolve()
        }, ms)
      )
    await Promise.all([
      oneAtATime('a', attempt('first', 30)),
      oneAtATime('a', attempt('second', 1)),
      oneAtATime('b', attempt('other client', 1)),
      oneAtATime('a', () => Promise.reject(new Error('x'))).catch(() => order.push('failed')),
      oneAtATime('a', attempt('after a failure', 1))
    ])
    expect(order).toEqual(['other client', 'first', 'second', 'failed', 'after a failure'])
  })

  it('a success on one account does not clear the failures on another', () => {
    for (let i = 0; i < 4; i++) {
      recordLoginFailure('a', 1000)
      recordLoginFailure('a|victim', 1000)
    }
    recordLoginFailure('a', 1000)
    recordLoginFailure('a|own', 1000)
    expect(loginRetryAfter('a', 1000)).toBeGreaterThan(0)

    clearLoginFailures('a', 'a|own')
    expect(loginRetryAfter('a', 1000)).toBe(0) // four left: under the limit again
    recordLoginFailure('a', 1000)
    expect(loginRetryAfter('a', 1000)).toBeGreaterThan(0)
  })
})

describe('secret guard', () => {
  it('flags the .env.sample placeholders only', () => {
    expect(isPlaceholderSecret('change-me')).toBe(true)
    expect(isPlaceholderSecret('change-me-to-a-long-random-string')).toBe(true)
    expect(isPlaceholderSecret(' Change-Me ')).toBe(true)
    expect(isPlaceholderSecret('Kq3vX0m9o1b7c2R8t5y4u6i0p1a2s3d4')).toBe(false)
    expect(isPlaceholderSecret('change-me-9f3a1c77e0b2468d')).toBe(false)
  })
})

describe('session password version', () => {
  it('changes when the password hash changes', () => {
    expect(passwordVersion('hash-one')).toHaveLength(16)
    expect(passwordVersion('hash-one')).toBe(passwordVersion('hash-one'))
    expect(passwordVersion('hash-one')).not.toBe(passwordVersion('hash-two'))
  })
})

describe('reminder template', () => {
  const ctx = {
    customerName: 'A & B <b>GmbH</b>',
    invoiceNumber: '2026-001',
    amountChf: "CHF 1'000.00",
    issuedDate: '2026-01-01',
    dueDate: '2026-01-31',
    daysOverdue: 3,
    senderName: 'Me'
  }
  it('escapes stored values in HTML bodies but not in the plain subject', () => {
    expect(renderTemplate('<p>Hi {customer}</p>', ctx, { html: true })).toBe(
      '<p>Hi A &amp; B &lt;b&gt;GmbH&lt;/b&gt;</p>'
    )
    expect(renderTemplate('Reminder for {customer}', ctx)).toBe('Reminder for A & B <b>GmbH</b>')
  })
  it('does not read stored values as replacement patterns', () => {
    const odd = { ...ctx, customerName: 'Shop $<5 $& $1' }
    expect(renderTemplate('Hi {customer}', odd, { html: true })).toBe('Hi Shop $&lt;5 $&amp; $1')
    expect(renderTemplate('Hi {customer}', odd)).toBe('Hi Shop $<5 $& $1')
  })
})
