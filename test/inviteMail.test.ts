import { beforeEach, describe, expect, it, vi } from 'vitest'
import { deliverInvite, inviteLink } from '../server/utils/inviteMail'
import type { User } from '../server/utils/users'

const withSiteUrl = (siteUrl: string) => vi.stubGlobal('useRuntimeConfig', () => ({ siteUrl }))

describe('inviteLink', () => {
  it('uses the configured public address', () => {
    withSiteUrl('https://books.example.ch/')
    expect(inviteLink('tok', 'http://10.0.0.5:3000')).toBe('https://books.example.ch/invite/tok')
  })

  it('falls back to the address the admin is using, so the link is never relative', () => {
    withSiteUrl('')
    expect(inviteLink('tok', 'http://10.0.0.5:3000')).toBe('http://10.0.0.5:3000/invite/tok')
  })
})

describe('deliverInvite', () => {
  const user = {
    id: 2,
    username: 'anna@example.com',
    name: 'Anna',
    email: 'anna@example.com'
  } as User
  const sendMail = vi.fn()

  beforeEach(() => {
    sendMail.mockReset()
    withSiteUrl('https://books.example.ch')
    // What the mail needs from the Nuxt runtime: the company row, the branded
    // layout, the sender address and the mailer.
    vi.stubGlobal('useDb', () => ({ prepare: () => ({ get: () => ({ name: 'Muster GmbH' }) }) }))
    vi.stubGlobal('buildBrandedEmail', async (_s: unknown, body: string) => ({
      html: body,
      text: body
    }))
    vi.stubGlobal('senderFromAddress', () => 'Muster GmbH <info@example.ch>')
    vi.stubGlobal('getMailer', () => ({ sendMail }))
  })

  it('mails the link to the invited person and hands it to the admin too', async () => {
    sendMail.mockResolvedValue({})
    const result = await deliverInvite(user, 'tok', 'http://10.0.0.5:3000')
    expect(result).toEqual({
      user,
      link: 'https://books.example.ch/invite/tok',
      mailed: true,
      shown: true
    })
    expect(sendMail).toHaveBeenCalledOnce()
    const mail = sendMail.mock.calls[0]![0]
    expect(mail.to).toBe('anna@example.com')
    expect(mail.html).toContain('https://books.example.ch/invite/tok')
  })

  it('still answers with the user and the link when the mail cannot be sent', async () => {
    sendMail.mockRejectedValue(new Error('no mail server'))
    await expect(deliverInvite(user, 'tok', 'http://10.0.0.5:3000')).resolves.toEqual({
      user,
      link: 'https://books.example.ch/invite/tok',
      mailed: false,
      shown: true
    })
  })

  it('keeps the link of an account in use from the admin when it was mailed', async () => {
    const active = { ...user, status: 'active' } as User
    sendMail.mockResolvedValue({})
    const mailed = await deliverInvite(active, 'tok', 'http://10.0.0.5:3000')
    expect(mailed).toEqual({ user: active, link: '', mailed: true, shown: false })
    expect(sendMail.mock.calls[0]![0].to).toBe('anna@example.com')

    sendMail.mockRejectedValue(new Error('no mail server'))
    const byHand = await deliverInvite(active, 'tok', 'http://10.0.0.5:3000')
    expect(byHand.link).toBe('https://books.example.ch/invite/tok')
    expect(byHand.shown).toBe(true)
  })
})
