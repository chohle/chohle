// A postal letter on A4 for a Swiss window envelope. Pure: the letter, the
// sender and the logo bytes in, the PDF out.
import PDFDocument from 'pdfkit'

const MM = 72 / 25.4
const PAGE = { width: 595.28, height: 841.89 }

// Where the recipient stands so it shows in the envelope's window. The same
// for C5 (the sheet folded once) and C4 (unfolded): both show the top of the
// sheet. Taken from common Swiss letter layouts; print one and hold it against
// your envelopes before relying on it.
const ADDRESS = {
  top: 50 * MM,
  width: 80 * MM,
  height: 32 * MM,
  x: { left: 22 * MM, right: 118 * MM }
}
const TEXT_LEFT = 22 * MM
const TEXT_WIDTH = PAGE.width - TEXT_LEFT - 20 * MM
const FOOTER_TOP = PAGE.height - 15 * MM

export interface LetterPdfInput {
  recipient: string
  language: string
  format: 'c5' | 'c4'
  windowSide: 'left' | 'right'
  /** YYYY-MM-DD */
  date: string
  subject: string
  body: string
  closing: string
  sender: {
    name: string
    street: string
    zip: string
    city: string
    phone: string
    email: string
    website: string
  }
  logo?: Buffer | null
}

/** "23. Dezember 2026" in the letter's language. */
export function letterDate(date: string, language: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString(`${language}-CH`, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC'
  })
}

export function renderLetterPdf(letter: LetterPdfInput): Promise<Buffer> {
  const { sender } = letter
  const pdf = new PDFDocument({
    size: 'A4',
    // Kept until the end, so the footer can be put on every page.
    bufferPages: true,
    margins: { top: 25 * MM, bottom: 22 * MM, left: TEXT_LEFT, right: 20 * MM }
  })
  const chunks: Buffer[] = []
  pdf.on('data', (c: Buffer) => chunks.push(c))
  const done = new Promise<Buffer>((resolve) => pdf.on('end', () => resolve(Buffer.concat(chunks))))

  // Letterhead: the logo, else the sender's name. On the side the window is not.
  const headX = letter.windowSide === 'left' ? ADDRESS.x.right : TEXT_LEFT
  let drewLogo = false
  if (letter.logo) {
    try {
      pdf.image(letter.logo, headX, 15 * MM, { fit: [170, 40] })
      drewLogo = true
    } catch {
      /* fall back to the name */
    }
  }
  if (!drewLogo && sender.name) {
    pdf
      .font('Helvetica-Bold')
      .fontSize(15)
      .fillColor('#111')
      .text(sender.name, headX, 17 * MM, { width: 80 * MM, lineBreak: false })
  }

  // The window: a small return line, then the recipient.
  const x = ADDRESS.x[letter.windowSide]
  const returnLine = [
    sender.name,
    sender.street,
    [sender.zip, sender.city].filter(Boolean).join(' ')
  ]
    .filter(Boolean)
    .join(', ')
  if (returnLine) {
    pdf
      .font('Helvetica')
      .fontSize(7)
      .fillColor('#000')
      .text(returnLine, x, ADDRESS.top - 5 * MM, {
        width: ADDRESS.width,
        height: 9,
        lineBreak: false,
        ellipsis: true,
        underline: true
      })
  }
  // A long address is set smaller rather than pushed out of the window.
  const lines = letter.recipient.split('\n').filter((l) => l.trim())
  pdf.font('Helvetica')
  let size = 11
  while (
    size > 7 &&
    (pdf.fontSize(size).heightOfString(lines.join('\n'), { width: ADDRESS.width }) >
      ADDRESS.height ||
      lines.some((l) => pdf.widthOfString(l) > ADDRESS.width))
  ) {
    size -= 0.5
  }
  pdf.fontSize(size).fillColor('#000').text(lines.join('\n'), x, ADDRESS.top, {
    width: ADDRESS.width,
    height: ADDRESS.height,
    ellipsis: true
  })

  // Fold mark for C5: the sheet is folded once, in the middle.
  if (letter.format === 'c5') {
    pdf
      .moveTo(4 * MM, PAGE.height / 2)
      .lineTo(8 * MM, PAGE.height / 2)
      .lineWidth(0.4)
      .strokeColor('#999')
      .stroke()
  }

  const place = [sender.city, letterDate(letter.date, letter.language)].filter(Boolean).join(', ')
  pdf
    .font('Helvetica')
    .fontSize(11)
    .fillColor('#111')
    .text(place, TEXT_LEFT, 98 * MM, {
      width: TEXT_WIDTH
    })

  pdf.y = 112 * MM
  if (letter.subject) {
    pdf.font('Helvetica-Bold').fontSize(11).text(letter.subject, TEXT_LEFT, pdf.y, {
      width: TEXT_WIDTH
    })
    pdf.moveDown(1.2)
  }
  pdf.font('Helvetica').fontSize(11).fillColor('#111')
  for (const paragraph of letter.body.split(/\n{2,}/)) {
    if (!paragraph.trim()) continue
    pdf.text(paragraph, TEXT_LEFT, pdf.y, { width: TEXT_WIDTH, lineGap: 2.5 })
    pdf.moveDown(0.8)
  }

  // The closing, room for a signature by hand, and the name.
  if (pdf.y > PAGE.height - 60 * MM) pdf.addPage()
  pdf.moveDown(0.6)
  if (letter.closing) pdf.text(letter.closing, TEXT_LEFT, pdf.y, { width: TEXT_WIDTH })
  pdf.moveDown(3.2)
  if (sender.name) pdf.text(sender.name, TEXT_LEFT, pdf.y, { width: TEXT_WIDTH })

  // The sender's contact details at the foot of every page.
  const footer = [
    [sender.name, sender.street, [sender.zip, sender.city].filter(Boolean).join(' ')]
      .filter(Boolean)
      .join(', '),
    sender.phone,
    sender.email,
    sender.website
  ]
    .filter(Boolean)
    .join('   ·   ')
  const pages = pdf.bufferedPageRange()
  for (let i = pages.start; footer && i < pages.start + pages.count; i++) {
    pdf.switchToPage(i)
    // Below the bottom margin, where text would otherwise start a new page.
    pdf.page.margins.bottom = 0
    pdf
      .font('Helvetica')
      .fontSize(7.5)
      .fillColor('#777')
      .text(footer, TEXT_LEFT, FOOTER_TOP, { width: TEXT_WIDTH, align: 'center', lineBreak: false })
  }

  pdf.end()
  return done
}
