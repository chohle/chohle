import type { H3Event } from 'h3'
import Database from 'better-sqlite3'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { runMigrations } from '../server/utils/migrate'
import { openSession } from '../server/utils/sessions'
import { signIn } from '../server/utils/signIn'
import { noticeAddress, sendNewDeviceMail } from '../server/utils/signInMail'

vi.mock('../server/utils/clientAddress', () => ({ clientAddress: () => '203.0.113.9' }))

const CHROME = 'Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36'
const FIREFOX = 'Mozilla/5.0 (Windows NT 10.0; rv:133.0) Gecko/20100101 Firefox/133.0'
const event = {} as H3Event
const eli = {
  id: 1,
  username: 'eli',
  name: 'Eli <b>',
  role: 'admin' as const,
  locale: 'en',
  password_hash: 'hash'
}

let db: Database.Database
let agent = CHROME
const setUserSession = vi.fn()
const sendMail = vi.fn()

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  db.prepare(
    "INSERT INTO users (id, username, role, status, email) VALUES (1, 'eli', 'admin', 'active', ''), (2, 'anna@example.com', 'member', 'active', 'anna@example.com')"
  ).run()
  agent = CHROME
  setUserSession.mockReset().mockResolvedValue(undefined)
  sendMail.mockReset().mockResolvedValue({})
  vi.stubGlobal('useDb', () => db)
  vi.stubGlobal('getHeader', () => agent)
  vi.stubGlobal('setUserSession', setUserSession)
  vi.stubGlobal('buildBrandedEmail', async (_s: unknown, body: string) => ({
    html: body,
    text: body
  }))
  vi.stubGlobal('senderFromAddress', () => 'Muster GmbH <info@example.ch>')
  vi.stubGlobal('getMailer', () => ({ sendMail }))
})

const companyAddress = (email: string | null) =>
  db
    .prepare(
      'INSERT INTO sender (id, name, email) VALUES (1, ?, ?) ON CONFLICT (id) DO UPDATE SET email = excluded.email'
    )
    .run('Muster GmbH', email)

describe('signIn', () => {
  it('opens a session and seals its secret into the server-only part of the cookie', async () => {
    await signIn(event, eli)
    expect(setUserSession).toHaveBeenCalledOnce()
    const data = setUserSession.mock.calls[0]![1]
    expect(data.user).toMatchObject({ id: 1, username: 'eli', role: 'admin' })
    expect(data.user).not.toHaveProperty('password_hash')
    expect(openSession(db, 1, data.secure.sid)).toBeDefined()
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('tells the owner about a device the account has not used, without waiting for it', async () => {
    companyAddress('info@example.ch')
    await signIn(event, eli)
    agent = FIREFOX
    let delivered!: () => void
    sendMail.mockReturnValue(new Promise<void>((resolve) => (delivered = resolve)))
    await signIn(event, eli)
    await vi.waitFor(() => expect(sendMail).toHaveBeenCalledOnce())
    expect(sendMail.mock.calls[0]![0].to).toBe('info@example.ch')
    delivered()
  })

  it('signs in all the same when the notice cannot be sent', async () => {
    companyAddress('info@example.ch')
    await signIn(event, eli)
    agent = FIREFOX
    sendMail.mockRejectedValue(new Error('connect ECONNREFUSED'))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await expect(signIn(event, eli)).resolves.toBeUndefined()
    await vi.waitFor(() => expect(warn).toHaveBeenCalledOnce())
    expect(setUserSession).toHaveBeenCalledTimes(2)
    warn.mockRestore()
  })
})

describe('noticeAddress', () => {
  it("is the account's own address", () => {
    companyAddress('info@example.ch')
    expect(noticeAddress(db, { id: 2, role: 'member' })).toBe('anna@example.com')
  })

  it('is the company address for an admin without one, and nothing for anyone else', () => {
    expect(noticeAddress(db, { id: 1, role: 'admin' })).toBe('')
    companyAddress('info@example.ch')
    expect(noticeAddress(db, { id: 1, role: 'admin' })).toBe('info@example.ch')
    db.prepare("UPDATE users SET email = '' WHERE id = 2").run()
    expect(noticeAddress(db, { id: 2, role: 'member' })).toBe('')
  })
})

describe('sendNewDeviceMail', () => {
  const where = { device: 'Firefox on <i>Windows</i>', ip: '203.0.113.9' }

  it('sends nothing when there is nowhere to send it', async () => {
    expect(await sendNewDeviceMail(db, eli, where)).toBe(false)
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('names the device and address, with nothing in it read as HTML', async () => {
    companyAddress('info@example.ch')
    expect(await sendNewDeviceMail(db, eli, where)).toBe(true)
    const mail = sendMail.mock.calls[0]![0]
    expect(mail.to).toBe('info@example.ch')
    expect(mail.html).toContain('Eli &lt;b&gt;')
    expect(mail.html).toContain('Firefox on &lt;i&gt;Windows&lt;/i&gt;')
    expect(mail.html).toContain('203.0.113.9')
    expect(mail.html).not.toContain('<i>')
  })

  it('passes a delivery failure on to the caller', async () => {
    companyAddress('info@example.ch')
    sendMail.mockRejectedValue(new Error('no route'))
    await expect(sendNewDeviceMail(db, eli, where)).rejects.toThrow('no route')
  })
})
