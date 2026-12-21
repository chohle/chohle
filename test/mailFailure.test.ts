import { describe, expect, it } from 'vitest'
import { mailFailure } from '../server/utils/mailFailure'

describe('mailFailure', () => {
  it('names the reason for the usual SMTP failures', () => {
    const dns = mailFailure(Object.assign(new Error('getaddrinfo ENOTFOUND x'), { code: 'EDNS' }))
    expect(dns.statusCode).toBe(502)
    expect(dns.statusMessage).toMatch(/name could not be found/)
    expect(mailFailure({ code: 'EAUTH' }).statusMessage).toMatch(/rejected the login/)
  })

  it('never passes a raw server message through', () => {
    const odd = mailFailure(new Error('554 5.7.1 <secret-internal-host> relay denied'))
    expect(odd.statusMessage).toBe('Email not sent: the mail server reported an error.')
  })

  it('keeps the explanation of the From-domain guard', () => {
    const guard = mailFailure(new Error('Refusing to send: From domain "@a.ch" does not match'))
    expect(guard.statusMessage).toMatch(/^Refusing to send/)
  })
})
