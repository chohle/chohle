// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { sanitizeInboundHtml } from '../app/utils/sanitizeHtml'

const blocked = (html: string) => sanitizeInboundHtml(html, false)

describe('sanitizeInboundHtml', () => {
  it('holds back remote images and keeps embedded ones', () => {
    const out = blocked(
      '<p>Hi <img src="https://sender.example/open.png"><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw="></p>'
    )
    expect(out.blocked).toBe(1)
    expect(out.html).not.toContain('sender.example')
    expect(out.html).toContain('data:image/gif')
  })

  it('drops every inline style that can fetch, however the URL is spelled', () => {
    for (const style of [
      'background:url(https://sender.example/a)',
      'background-image:u\\72l(https://sender.example/a)',
      'background-image:image-set("https://sender.example/a" 1x)',
      'background-image:-webkit-image-set("https://sender.example/a" 1x)',
      'list-style:URL( "https://sender.example/a" )'
    ]) {
      // Single-quoted attribute: some of the styles contain double quotes.
      const out = blocked(`<p style='color:red;${style}'>x</p>`)
      expect(out.html, style).not.toContain('sender.example')
      expect(out.html, style).toContain('color:red')
      expect(out.blocked, style).toBe(1)
    }
  })

  it('handles a hostile style in linear time', () => {
    const started = Date.now()
    blocked(`<p style="${'url('.repeat(64000)}">x</p>`)
    expect(Date.now() - started).toBeLessThan(1000)
  })

  it('counts removed media so the reader is offered to load it', () => {
    const out = blocked('<video controls src="https://sender.example/movie.mp4"></video>')
    expect(out.html).not.toContain('sender.example')
    expect(out.blocked).toBe(1)
  })

  it('loads everything once the reader asked for it', () => {
    const out = sanitizeInboundHtml('<img src="https://sender.example/open.png">', true)
    expect(out.blocked).toBe(0)
    expect(out.html).toContain('sender.example')
  })
})
