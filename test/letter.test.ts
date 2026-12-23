import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { fillLetterPlaceholders, letterRecipient } from '../shared/utils/letter'
import { letterDate, renderLetterPdf } from '../server/utils/letterPdf'

vi.stubGlobal('createError', (e: { statusCode: number; statusMessage: string }) =>
  Object.assign(new Error(e.statusMessage), e)
)
const { parseLetter, parseLetterTemplate } = await import('../server/utils/letter')

const valid = {
  recipient: 'Müller Bau AG\nBahnhofstrasse 1\n8001 Zürich',
  language: 'de',
  format: 'c5',
  windowSide: 'right',
  date: '2026-12-23',
  subject: 'Kündigung',
  body: 'Guten Tag\n\nhiermit …',
  closing: 'Freundliche Grüsse'
}

describe('letterRecipient', () => {
  it('builds the address block and leaves out the country for Switzerland', () => {
    expect(
      letterRecipient({
        name: 'Müller Bau AG',
        contact_person: 'Thomas Müller',
        street: 'Bahnhofstrasse 1',
        zip: '8001',
        city: 'Zürich',
        country: 'CH'
      })
    ).toBe('Müller Bau AG\nThomas Müller\nBahnhofstrasse 1\n8001 Zürich')
  })

  it('adds the country abroad and skips empty lines', () => {
    expect(letterRecipient({ name: 'Anna', zip: '10115', city: 'Berlin', country: 'de' })).toBe(
      'Anna\n10115 Berlin\nDE'
    )
  })
})

describe('fillLetterPlaceholders', () => {
  it('fills the known names and leaves other braces alone', () => {
    expect(
      fillLetterPlaceholders('Guten Tag {contact}, {customer} {amount} {date}', {
        contact: 'Herr Müller',
        customer: 'Müller Bau AG'
      })
    ).toBe('Guten Tag Herr Müller, Müller Bau AG {amount} ')
  })
})

describe('parseLetter', () => {
  it('accepts a complete letter and trims it', () => {
    expect(parseLetter({ ...valid, subject: '  Kündigung ' }).subject).toBe('Kündigung')
  })

  it.each([
    ['date', '23.12.2026'],
    ['date', '2026-02-30'],
    ['format', 'a3'],
    ['windowSide', 'top'],
    ['language', 'xx'],
    ['body', 42],
    ['subject', 'x'.repeat(201)]
  ])('rejects a bad %s', (field, value) => {
    expect(() => parseLetter({ ...valid, [field]: value })).toThrow()
  })
})

describe('parseLetterTemplate', () => {
  it('needs a name', () => {
    expect(() => parseLetterTemplate({ name: ' ', body: 'x' })).toThrow()
    expect(parseLetterTemplate({ name: 'Kündigung', body: 'x' }).name).toBe('Kündigung')
  })
})

describe('letter PDF', () => {
  it('writes the date in the letter language', () => {
    expect(letterDate('2026-12-23', 'de')).toBe('23. Dezember 2026')
    expect(letterDate('2026-12-23', 'fr')).toBe('23 décembre 2026')
  })

  const sender = {
    name: 'chohle GmbH',
    street: 'Seestrasse 1',
    zip: '8002',
    city: 'Zürich',
    phone: '',
    email: 'hello@example.ch',
    website: ''
  }
  const fonts = {
    regular: readFileSync('server/assets/fonts/Geist-Regular.ttf'),
    bold: readFileSync('server/assets/fonts/Geist-Bold.ttf')
  }
  const base = { ...valid, format: 'c5', windowSide: 'right', sender, fonts } as const

  it('renders one page for a short letter', async () => {
    const pdf = await renderLetterPdf(base)
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')
    expect(pdf.toString('latin1').match(/\/Type \/Page\b/g)).toHaveLength(1)
  })

  it('is a PDF/A-2b with its fonts embedded', async () => {
    const text = (await renderLetterPdf(base)).toString('latin1')
    expect(text).toContain('<pdfaid:part>2</pdfaid:part>')
    expect(text).toContain('<pdfaid:conformance>B</pdfaid:conformance>')
    expect(text).toContain('/FontFile2')
    expect(text).not.toContain('/Helvetica')
  })

  it('continues a long letter on a second page', async () => {
    const pdf = await renderLetterPdf({
      ...base,
      body: Array(60).fill('Ein Absatz Text.').join('\n\n')
    })
    expect(pdf.toString('latin1').match(/\/Type \/Page\b/g)!.length).toBeGreaterThan(1)
  })

  it('survives an address far too long for the window', async () => {
    const pdf = await renderLetterPdf({
      ...base,
      recipient: Array(14).fill('Eine sehr lange Zeile '.repeat(4)).join('\n')
    })
    expect(pdf.toString('latin1').match(/\/Type \/Page\b/g)).toHaveLength(1)
  })
})
