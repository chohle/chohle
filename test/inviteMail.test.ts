import { describe, expect, it, vi } from 'vitest'
import { inviteLink } from '../server/utils/inviteMail'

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
