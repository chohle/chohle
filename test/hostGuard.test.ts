import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { isBlockedAddress, resolveConnectableHost } from '../server/utils/hostGuard'
import {
  MAX_MAIL_HTML_CHARS,
  MAX_MAIL_TEXT_CHARS,
  capMailBody,
  mailPreview
} from '../server/utils/mailBody'

describe('isBlockedAddress', () => {
  it('blocks loopback, private, link-local and reserved IPv4', () => {
    for (const ip of [
      '127.0.0.1',
      '0.0.0.0',
      '10.1.2.3',
      '172.16.0.1',
      '172.31.255.255',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '192.0.0.8',
      '198.18.0.1',
      '224.0.0.1',
      '255.255.255.255'
    ]) {
      expect(isBlockedAddress(ip), ip).toBe(true)
    }
  })

  it('allows public IPv4', () => {
    for (const ip of ['8.8.8.8', '172.32.0.1', '100.128.0.1', '193.5.1.1']) {
      expect(isBlockedAddress(ip), ip).toBe(false)
    }
  })

  it('blocks internal IPv6, including every way to write an embedded IPv4', () => {
    for (const ip of [
      '::',
      '::1',
      'fe80::1',
      'fd00::1',
      'fc00::1',
      'ff02::1',
      '::ffff:127.0.0.1',
      '::ffff:7f00:1',
      '0:0:0:0:0:ffff:a00:1',
      '::10.0.0.1',
      '64:ff9b::a9fe:a9fe',
      '64:ff9b:1::a00:1',
      'fec0::1',
      '2001:0:abcd::1',
      '100::1',
      '2002:c0a8:101::1'
    ]) {
      expect(isBlockedAddress(ip), ip).toBe(true)
    }
  })

  it('allows public IPv6 and rejects text that is no address', () => {
    expect(isBlockedAddress('2606:4700:4700::1111')).toBe(false)
    expect(isBlockedAddress('::ffff:8.8.8.8')).toBe(false)
    expect(isBlockedAddress('not-an-ip')).toBe(true)
  })
})

describe('resolveConnectableHost', () => {
  const inherited = process.env.IMAP_ALLOW_PRIVATE_HOSTS
  beforeEach(() => {
    delete process.env.IMAP_ALLOW_PRIVATE_HOSTS
  })
  afterEach(() => {
    if (inherited === undefined) delete process.env.IMAP_ALLOW_PRIVATE_HOSTS
    else process.env.IMAP_ALLOW_PRIVATE_HOSTS = inherited
  })

  it('refuses a literal internal address and passes a public one through', async () => {
    await expect(resolveConnectableHost('127.0.0.1')).rejects.toThrow(/private or loopback/)
    await expect(resolveConnectableHost('::ffff:7f00:1')).rejects.toThrow(/private or loopback/)
    await expect(resolveConnectableHost('8.8.8.8')).resolves.toBe('8.8.8.8')
  })

  it('refuses a name that resolves to loopback', async () => {
    await expect(resolveConnectableHost('localhost')).rejects.toThrow(/private or loopback/)
  })

  it('returns the host untouched when private hosts are allowed', async () => {
    process.env.IMAP_ALLOW_PRIVATE_HOSTS = '1'
    await expect(resolveConnectableHost('localhost')).resolves.toBe('localhost')
  })
})

describe('capMailBody', () => {
  it('leaves ordinary bodies alone', () => {
    expect(capMailBody('<p>hi</p>', 'hi')).toEqual({ html: '<p>hi</p>', text: 'hi' })
  })

  it('cuts oversized text', () => {
    const { text } = capMailBody('', 'x'.repeat(MAX_MAIL_TEXT_CHARS + 50))
    expect(text.length).toBeLessThan(MAX_MAIL_TEXT_CHARS + 10)
    expect(text.endsWith('[…]')).toBe(true)
  })

  it('drops oversized HTML and keeps the text part', () => {
    const huge = '<p>' + 'y'.repeat(MAX_MAIL_HTML_CHARS) + '</p>'
    expect(capMailBody(huge, 'plain version')).toEqual({ html: '', text: 'plain version' })
  })

  it('derives text from oversized HTML when there is no text part', () => {
    const huge =
      '<style>p{color:red}</style><p>hello there</p>' + '<br>'.repeat(MAX_MAIL_HTML_CHARS)
    const { html, text } = capMailBody(huge, '')
    expect(html).toBe('')
    expect(text.startsWith('hello there')).toBe(true)
  })
})

describe('mailPreview', () => {
  it('prefers the text part', () => {
    expect(mailPreview('  Hello\n there ', '<p>ignored</p>')).toBe('Hello there')
  })

  it('finds the words behind an inline image of any size', () => {
    const image = `<img src="data:image/png;base64,${'A'.repeat(201_000)}">`
    expect(mailPreview('', `${image}<p>Offer attached</p>`)).toBe('Offer attached')
  })

  it('drops styles and an unfinished tag', () => {
    expect(mailPreview('', '<style>p{color:red}</style><p>Hi</p><img src="data:')).toBe('Hi')
  })
})
