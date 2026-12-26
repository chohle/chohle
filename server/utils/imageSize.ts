// Pixel dimensions of an image, read from its header. A few hundred kilobytes
// of PNG can declare tens of thousands of pixels a side; pdfkit inflates the
// whole bitmap when it embeds one, which is enough to run the server out of
// memory. Images are measured before they are stored or drawn.

import { inflateSync } from 'node:zlib'

export interface ImageSize {
  width: number
  height: number
}

export const MAX_IMAGE_SIDE = 8000
const MAX_IMAGE_PIXELS = 20_000_000

function pngSize(b: Buffer): ImageSize | null {
  // 8-byte signature, then the IHDR chunk: length, "IHDR", width, height.
  if (b.length < 24 || b.toString('latin1', 12, 16) !== 'IHDR') return null
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) }
}

// Samples per pixel for each PNG colour type.
const PNG_CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }
// Bits per sample the format allows for each colour type.
const PNG_DEPTHS: Record<number, number[]> = {
  0: [1, 2, 4, 8, 16],
  2: [8, 16],
  3: [1, 2, 4, 8],
  4: [8, 16],
  6: [8, 16]
}

/**
 * True when the pixel data of a PNG is no larger than its header says. The
 * decoder in pdfkit takes the size from the last IHDR chunk it meets and
 * inflates the pixel data whole, so a file with a second header, or a few
 * megabytes that inflate to gigabytes, would pass a check of the first header
 * alone.
 */
function pngDataFits(b: Buffer, size: ImageSize): boolean {
  const channels = PNG_CHANNELS[b[25]!]
  const depth = b[24]!
  // The depth sets how much may be inflated below, so it must be a real one.
  if (!channels || !PNG_DEPTHS[b[25]!]!.includes(depth)) return false
  const rowBytes = Math.ceil((size.width * channels * depth) / 8)
  // One filter byte per row; an interlaced image has up to seven passes of rows.
  const maxBytes = size.height * (rowBytes + 8) + 64

  const data: Buffer[] = []
  let pos = 8
  for (let n = 0; pos + 8 <= b.length; n++) {
    const length = b.readUInt32BE(pos)
    const type = b.toString('latin1', pos + 4, pos + 8)
    if (type === 'IHDR' && n > 0) return false
    if (type === 'IEND') break
    if (type === 'IDAT') data.push(b.subarray(pos + 8, pos + 8 + length))
    pos += 12 + length
  }
  try {
    inflateSync(Buffer.concat(data), { maxOutputLength: maxBytes })
  } catch (e) {
    // Too much data. A damaged stream is left to the decoder, which draws
    // what it can or fails on its own.
    if ((e as NodeJS.ErrnoException).code === 'ERR_BUFFER_TOO_LARGE') return false
  }
  return true
}

function gifSize(b: Buffer): ImageSize | null {
  if (b.length < 10) return null
  return { width: b.readUInt16LE(6), height: b.readUInt16LE(8) }
}

function jpegSize(b: Buffer): ImageSize | null {
  let i = 2
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null
    const marker = b[i + 1]!
    if (marker === 0xff) {
      i++ // fill byte
      continue
    }
    // Start-of-frame markers carry the dimensions (C4, C8 and CC are not SOF).
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) }
    }
    // Markers without a length field.
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2
      continue
    }
    i += 2 + b.readUInt16BE(i + 2)
  }
  return null
}

function webpSize(b: Buffer): ImageSize | null {
  if (b.length < 30) return null
  const kind = b.toString('latin1', 12, 16)
  if (kind === 'VP8X') {
    return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) }
  }
  if (kind === 'VP8 ') {
    return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff }
  }
  if (kind === 'VP8L') {
    const bits = b.readUInt32LE(21)
    return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >> 14) & 0x3fff) }
  }
  return null
}

/** Dimensions of a PNG, JPEG, GIF or WebP; null when they cannot be read. */
export function imageSize(b: Buffer): ImageSize | null {
  try {
    if (b.length >= 8 && b[0] === 0x89 && b.toString('latin1', 1, 4) === 'PNG') return pngSize(b)
    if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8) return jpegSize(b)
    if (b.toString('latin1', 0, 3) === 'GIF') return gifSize(b)
    if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
      return webpSize(b)
    }
  } catch {
    /* truncated header */
  }
  return null
}

/** True when the image can be decoded without using an unreasonable amount of memory. */
export function isDrawableImage(b: Buffer): boolean {
  const size = imageSize(b)
  if (!size || size.width < 1 || size.height < 1) return false
  if (
    size.width > MAX_IMAGE_SIDE ||
    size.height > MAX_IMAGE_SIDE ||
    size.width * size.height > MAX_IMAGE_PIXELS
  ) {
    return false
  }
  return b[0] === 0x89 ? pngDataFits(b, size) : true
}
