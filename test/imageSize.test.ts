import { deflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { imageSize, isDrawableImage } from '../server/utils/imageSize'

function pngHeader(width: number, height: number): Buffer {
  const b = Buffer.alloc(33)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b)
  b.writeUInt32BE(13, 8)
  b.write('IHDR', 12, 'latin1')
  b.writeUInt32BE(width, 16)
  b.writeUInt32BE(height, 20)
  return Buffer.concat([b, deflateSync(Buffer.alloc(16))])
}

function jpeg(width: number, height: number): Buffer {
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x04, 0x00, 0x00])
  const sof = Buffer.from([0xff, 0xc2, 0x00, 0x11, 0x08, 0, 0, 0, 0, 0x03])
  sof.writeUInt16BE(height, 5)
  sof.writeUInt16BE(width, 7)
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, sof, Buffer.alloc(12)])
}

function gif(width: number, height: number): Buffer {
  const b = Buffer.alloc(13)
  b.write('GIF89a', 0, 'latin1')
  b.writeUInt16LE(width, 6)
  b.writeUInt16LE(height, 8)
  return b
}

function webpVp8x(width: number, height: number): Buffer {
  const b = Buffer.alloc(30)
  b.write('RIFF', 0, 'latin1')
  b.write('WEBP', 8, 'latin1')
  b.write('VP8X', 12, 'latin1')
  b.writeUIntLE(width - 1, 24, 3)
  b.writeUIntLE(height - 1, 27, 3)
  return b
}

describe('imageSize', () => {
  it('reads the dimensions of each supported format', () => {
    expect(imageSize(pngHeader(640, 480))).toEqual({ width: 640, height: 480 })
    expect(imageSize(jpeg(1920, 1080))).toEqual({ width: 1920, height: 1080 })
    expect(imageSize(gif(32, 16))).toEqual({ width: 32, height: 16 })
    expect(imageSize(webpVp8x(800, 600))).toEqual({ width: 800, height: 600 })
  })

  it('returns null for anything else or a cut-off header', () => {
    expect(imageSize(Buffer.from('%PDF-1.7'))).toBeNull()
    expect(imageSize(pngHeader(10, 10).subarray(0, 12))).toBeNull()
    expect(imageSize(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBeNull()
  })
})

describe('isDrawableImage', () => {
  it('accepts ordinary images', () => {
    expect(isDrawableImage(pngHeader(2000, 800))).toBe(true)
    expect(isDrawableImage(jpeg(4032, 3024))).toBe(true)
  })

  it('refuses a small file that declares a huge bitmap', () => {
    expect(isDrawableImage(pngHeader(30000, 30000))).toBe(false)
    expect(isDrawableImage(pngHeader(7000, 7000))).toBe(false) // under the side limit, over the area
    expect(isDrawableImage(jpeg(65000, 100))).toBe(false)
    expect(isDrawableImage(webpVp8x(16000, 16000))).toBe(false)
  })

  it('refuses what it cannot measure', () => {
    expect(isDrawableImage(Buffer.from('not an image'))).toBe(false)
    expect(isDrawableImage(pngHeader(0, 10))).toBe(false)
  })
})
