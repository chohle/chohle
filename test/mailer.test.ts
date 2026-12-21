import { beforeEach, describe, expect, it, vi } from 'vitest'

const send = vi.fn()
vi.mock('nodemailer', () => ({
  default: { createTransport: () => ({ sendMail: (opts: unknown) => send(opts) }) }
}))
vi.mock('../server/utils/demo', () => ({ isDemo: () => false }))

// A fresh module per test: the transport is built once and kept.
async function mailer(user = '') {
  vi.resetModules()
  vi.stubGlobal('useRuntimeConfig', () => ({
    smtp: { host: 'smtp.example.com', port: '587', secure: '', user, pass: 'x' }
  }))
  return (await import('../server/utils/mailer')).getMailer()
}

beforeEach(() => {
  send.mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('getMailer', () => {
  it('passes a successful send through', async () => {
    send.mockResolvedValue({ messageId: 'abc' })
    const result = await (await mailer()).sendMail({ to: 'a@example.com' })
    expect(result).toEqual({ messageId: 'abc' })
  })

  it('answers a rejected send with a 502 that names the reason', async () => {
    send.mockRejectedValue(Object.assign(new Error('Invalid login: 535'), { code: 'EAUTH' }))
    await expect((await mailer()).sendMail({ to: 'a@example.com' })).rejects.toMatchObject({
      statusCode: 502,
      statusMessage: expect.stringMatching(/rejected the login/)
    })
  })

  it('answers the From-domain refusal with a 502 as well, without sending', async () => {
    const t = await mailer('me@company.ch')
    await expect(
      t.sendMail({ from: 'Me <me@other.ch>', to: 'a@example.com' })
    ).rejects.toMatchObject({
      statusCode: 502,
      statusMessage: expect.stringMatching(/^Refusing to send/)
    })
    expect(send).not.toHaveBeenCalled()
  })
})
