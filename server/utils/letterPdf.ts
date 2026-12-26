// A postal letter on A4 for a Swiss window envelope. Pure: the letter, the
// sender and the logo bytes in, the PDF out.
import PDFDocument from 'pdfkit'

const MM = 72 / 25.4
const PAGE = { width: 595.28, height: 841.89 }

// Where the recipient stands so it shows in the envelope's window: inside the
// address field ePost documents for A4 letters (64 × 30 mm, 52 mm from the
// top, 20 mm from the left edge or 117 mm for a window on the right). The same
// for C5 (the sheet folded once) and C4 (unfolded): both show the top of the
// sheet.
const ADDRESS = {
  top: 53 * MM,
  width: 62 * MM,
  height: 28 * MM,
  x: { left: 21 * MM, right: 118 * MM }
}
const TEXT_LEFT = 22 * MM
const TEXT_WIDTH = PAGE.width - TEXT_LEFT - 20 * MM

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
  /** A picture of the signature, drawn in the room left for one. */
  signatureImage?: Buffer | null
  /** The typeface, embedded in the file. */
  fonts: { regular: Buffer; bold: Buffer }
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

/**
 * `attach` draws what goes in the same envelope, on pages of its own after the
 * letter.
 */
export function renderLetterPdf(
  letter: LetterPdfInput,
  attach?: (pdf: PDFKit.PDFDocument) => void
): Promise<Buffer> {
  const { sender } = letter
  // PDF/A-2b: every font is embedded and the colours are declared, so a print
  // service (ePost asks for PDF/A) reproduces the sheet exactly.
  const pdf = new PDFDocument({
    size: 'A4',
    pdfVersion: '1.7',
    subset: 'PDF/A-2b',
    bufferPages: !!attach,
    info: { Title: letter.subject || 'Letter', Author: sender.name },
    margins: { top: 25 * MM, bottom: 22 * MM, left: TEXT_LEFT, right: 20 * MM }
  })
  pdf.registerFont('Regular', letter.fonts.regular)
  pdf.registerFont('Bold', letter.fonts.bold)
  const chunks: Buffer[] = []
  pdf.on('data', (c: Buffer) => chunks.push(c))
  const done = new Promise<Buffer>((resolve) => pdf.on('end', () => resolve(Buffer.concat(chunks))))

  // Letterhead, on the side the window is not: the logo or the name, then the
  // sender's address and how to reach them.
  const headX = letter.windowSide === 'left' ? ADDRESS.x.right : TEXT_LEFT
  let headY = 15 * MM
  let drewLogo = false
  if (letter.logo) {
    try {
      pdf.image(letter.logo, headX, headY, { fit: [170, 40] })
      drewLogo = true
      headY += 46
    } catch {
      /* fall back to the name */
    }
  }
  if (!drewLogo && sender.name) {
    pdf
      .font('Bold')
      .fontSize(13)
      .fillColor('#111')
      .text(sender.name, headX, headY, { width: ADDRESS.width, lineBreak: false, ellipsis: true })
    headY += 19
  }
  const details = [
    // Beside a logo the name is written out; under the name it would repeat.
    drewLogo ? sender.name : '',
    sender.street,
    [sender.zip, sender.city].filter(Boolean).join(' '),
    sender.phone,
    sender.email,
    sender.website
  ].filter(Boolean)
  pdf.font('Regular').fontSize(8).fillColor('#444')
  for (const line of details) {
    pdf.text(line, headX, headY, { width: ADDRESS.width, lineBreak: false, ellipsis: true })
    headY += 10.5
  }

  // The window: the recipient alone. The sender is in the letterhead.
  const x = ADDRESS.x[letter.windowSide]
  // A long address is set smaller rather than pushed out of the window.
  const lines = letter.recipient.split('\n').filter((l) => l.trim())
  pdf.font('Regular')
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
    .font('Regular')
    .fontSize(11)
    .fillColor('#111')
    .text(place, TEXT_LEFT, 98 * MM, {
      width: TEXT_WIDTH
    })

  pdf.y = 112 * MM
  if (letter.subject) {
    pdf.font('Bold').fontSize(11).text(letter.subject, TEXT_LEFT, pdf.y, {
      width: TEXT_WIDTH
    })
    pdf.moveDown(1.2)
  }
  pdf.font('Regular').fontSize(11).fillColor('#111')
  for (const paragraph of letter.body.split(/\n{2,}/)) {
    if (!paragraph.trim()) continue
    pdf.text(paragraph, TEXT_LEFT, pdf.y, { width: TEXT_WIDTH, lineGap: 2.5 })
    pdf.moveDown(0.8)
  }

  // The closing, room for a signature by hand, and the name.
  if (pdf.y > PAGE.height - 60 * MM) pdf.addPage()
  pdf.moveDown(0.6)
  if (letter.closing) pdf.text(letter.closing, TEXT_LEFT, pdf.y, { width: TEXT_WIDTH })
  const gapTop = pdf.y
  pdf.moveDown(3.2)
  if (letter.signatureImage) {
    try {
      pdf.image(letter.signatureImage, TEXT_LEFT, gapTop + 3, { fit: [160, pdf.y - gapTop - 6] })
    } catch {
      /* an image pdfkit cannot draw: the room stays empty, as for a signature by hand */
    }
  }
  pdf.fillColor('#111')
  if (sender.name) pdf.text(sender.name, TEXT_LEFT, pdf.y, { width: TEXT_WIDTH })

  attach?.(pdf)
  pdf.end()
  return done
}
