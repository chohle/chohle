import { describe, it, expect } from 'vitest'
import { htmlToText, renderEmail } from '../server/utils/emailTemplate'

describe('htmlToText', () => {
  it('strips tags and decodes the common entities', () => {
    expect(htmlToText('<p>Hello <b>world</b></p>')).toBe('Hello world')
    expect(htmlToText('a &amp; b')).toBe('a & b')
    expect(htmlToText('1 &lt; 2 &gt; 0')).toBe('1 < 2 > 0')
    expect(htmlToText('say &quot;hi&quot;')).toBe('say "hi"')
  })

  it('converts block tags and <br> to newlines', () => {
    expect(htmlToText('<p>one</p><p>two</p>')).toBe('one\ntwo')
    expect(htmlToText('a<br>b')).toBe('a\nb')
  })

  // Regression for CodeQL js/double-escaping: &amp; must be decoded LAST, so an
  // already-escaped entity is not unescaped twice.
  it('decodes &amp; last so escaped entities are not double-unescaped', () => {
    // "&amp;lt;" is the escaped form of the literal text "&lt;". It must decode
    // to "&lt;", NOT to "<".
    expect(htmlToText('&amp;lt;')).toBe('&lt;')
    expect(htmlToText('a &amp;gt; b')).toBe('a &gt; b')
    expect(htmlToText('&amp;amp;')).toBe('&amp;')
  })
})

describe('long hostile input', () => {
  it('strips tags with a "<" inside and stays fast on a long run of "<"', () => {
    expect(htmlToText('<span title="<">Hello</span>')).toBe('Hello')
    expect(htmlToText('1 <> 2 <b>3</b>')).toBe('1 <> 2 3')
    const started = Date.now()
    htmlToText('<'.repeat(300_000))
    htmlToText('<<'.repeat(100_000) + 'x>'.repeat(100_000))
    expect(Date.now() - started).toBeLessThan(2000)
  })

  it('renders a body with an unclosed image tag quickly, and still styles a real one', () => {
    expect(renderEmail({ name: 'x' }, '<img src="a.png" />')).toContain(
      '<img src="a.png" style="max-width:100%;height:auto" />'
    )
    // A "<" or ">" inside a quoted attribute does not end the tag.
    expect(renderEmail({ name: 'x' }, '<img src="a.png" alt="a > b <" width="1600">')).toContain(
      '<img src="a.png" alt="a > b <" width="1600" style="max-width:100%;height:auto" />'
    )
    expect(renderEmail({ name: 'x' }, '<IMG style="border:0" src=a.png>')).toContain(
      '<img style="border:0;max-width:100%;height:auto" src=a.png />'
    )
    const started = Date.now()
    renderEmail({ name: 'x' }, '<img' + ' '.repeat(300_000))
    renderEmail({ name: 'x' }, '<img "'.repeat(60_000))
    expect(Date.now() - started).toBeLessThan(2000)
  })
})
