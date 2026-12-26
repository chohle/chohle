import { createReadStream, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs'
import { readFile, rm, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { basename, extname, join } from 'node:path'
import type { H3Event } from 'h3'
import { demoUploadsDir, isDemo } from './demo'
import { MAX_IMAGE_SIDE, isDrawableImage } from './imageSize'

// In demo mode every visitor's uploads go to a folder of their own sandbox,
// removed together with it, so visitors never share files or fill the disk.
export function uploadsDir(): string {
  const sid = isDemo() ? (useEvent()?.context?.demoSid as string | undefined) : undefined
  if (isDemo() && !sid) throw new Error('demo mode: no sandbox bound to this request')
  const dir = sid ? demoUploadsDir(sid) : process.env.UPLOADS_PATH || 'data/uploads'
  mkdirSync(dir, { recursive: true })
  return dir
}

// Editor/email images live in their own subdirectory and are the ONLY uploads
// served publicly (so private receipts in uploadsDir() are never exposed by a
// guessed name). Referenced by absolute URL from sent emails.
export function emailAssetsDir(): string {
  const dir = join(uploadsDir(), 'email')
  mkdirSync(dir, { recursive: true })
  return dir
}

// SVG is intentionally excluded: it can carry inline <script>/onload that
// executes when the file is opened directly, and these uploads are served
// from the app's own origin. Raster formats cover the logo use case.
export const ALLOWED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']

// Document files a user can attach to a quote alongside editor-written ones —
// for when Word/Google-Docs layouts can't be reproduced in the in-app editor.
export const ALLOWED_DOC_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', // docx
  'application/msword', // doc
  'application/vnd.oasis.opendocument.text', // odt
  'application/rtf',
  'text/rtf'
]

const CONTENT_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.doc': 'application/msword',
  '.odt': 'application/vnd.oasis.opendocument.text',
  '.rtf': 'application/rtf'
}

// The 8-byte PNG signature. Used to confirm a file claiming to be a PNG really
// is one, so a renamed/mislabelled image can't get stored and then render
// broken where we embed it (e.g. the invoice logo in the printed PDF).
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

// Cap on a single receipt upload so a huge file can't fill the disk.
export const MAX_RECEIPT_BYTES = 20 * 1024 * 1024

// Sniff a receipt's real type from its magic bytes, ignoring the client-declared
// MIME (which can't be trusted). Returns the mime, or null if it isn't one of
// the allowed receipt formats. Also yields the canonical extension to store.
export function detectReceiptType(buf: Buffer): { mime: string; ext: string } | null {
  const b = buf
  if (b.length >= 4 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) {
    return { mime: 'application/pdf', ext: '.pdf' } // %PDF
  }
  if (b.length >= 8 && b.subarray(0, 8).equals(PNG_SIGNATURE)) {
    return { mime: 'image/png', ext: '.png' }
  }
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    return { mime: 'image/jpeg', ext: '.jpg' }
  }
  if (b.length >= 6 && b.subarray(0, 3).toString('latin1') === 'GIF') {
    return { mime: 'image/gif', ext: '.gif' }
  }
  if (
    b.length >= 12 &&
    b.subarray(0, 4).toString('latin1') === 'RIFF' &&
    b.subarray(8, 12).toString('latin1') === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: '.webp' }
  }
  return null
}

// What the file is comes from its first bytes, never from the type or file
// name the client sent: the stored extension decides how it is served later.
function sniffedImageExt(
  file: { data: Buffer; type?: string },
  allowedTypes: readonly string[]
): string {
  const found = detectReceiptType(file.data)
  if (!found || !allowedTypes.includes(found.mime)) {
    throw createError({
      statusCode: 415,
      statusMessage: `Unsupported image type: ${found?.mime ?? file.type ?? 'unknown'}`
    })
  }
  // Images end up in PDFs, where a huge bitmap is decoded in full.
  if (!isDrawableImage(file.data)) {
    throw createError({
      statusCode: 413,
      statusMessage: `Image dimensions too large (max ${MAX_IMAGE_SIDE} px a side)`
    })
  }
  return found.ext
}

// Logos and inline images are small; nothing legitimate comes near this.
const MAX_IMAGE_BYTES = 5 * 1024 * 1024

// Reads a single uploaded image from a multipart request, stores it, returns
// the name. Pass `allowedTypes` to narrow the accepted formats — e.g. the
// company logo is PNG-only so it reproduces cleanly (with transparency) in the
// invoice PDF; the default covers the broader raster set for other uploads.
export async function saveImageUpload(
  event: H3Event,
  allowedTypes: readonly string[] = ALLOWED_IMAGE_TYPES
): Promise<string> {
  const parts = await readMultipartFormData(event)
  const file = (parts ?? []).find((p) => p.filename && p.data?.length)
  if (!file) {
    throw createError({ statusCode: 400, statusMessage: 'No file' })
  }
  if (file.data.length > MAX_IMAGE_BYTES) {
    throw createError({ statusCode: 413, statusMessage: 'Image too large (max 5 MB)' })
  }
  const storedName = `${randomUUID()}${sniffedImageExt(file, allowedTypes)}`
  await writeFile(join(uploadsDir(), storedName), file.data)
  return storedName
}

// Strip characters a filename must never carry into storage or an HTTP header:
// CR/LF and control chars (header injection), plus quotes/backslashes. Collapses
// whitespace and falls back to a default when nothing usable is left.
export function sanitizeFilename(name: string | null | undefined, fallback = 'Dokument'): string {
  const cleaned = (name ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f"\\]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return cleaned || fallback
}

// Build a header-injection-safe Content-Disposition value. The quoted filename
// is reduced to plain ASCII; a filename* (RFC 5987) carries the full UTF-8 name
// for clients that support it.
export function contentDisposition(
  filename: string,
  type: 'inline' | 'attachment' = 'attachment'
): string {
  const base = sanitizeFilename(filename, 'file')
  // eslint-disable-next-line no-control-regex
  const ascii = base.replace(/[^\x20-\x7e]/g, '_') || 'file'
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(base)}`
}

const MAX_DOC_BYTES = 25 * 1024 * 1024

// Save an uploaded document (PDF/DOCX/…) to the private uploads dir. Returns the
// stored name, the original filename (for the email attachment), and the mime.
export async function saveDocumentUpload(
  event: H3Event
): Promise<{ storedName: string; originalName: string; mime: string }> {
  const parts = await readMultipartFormData(event)
  const file = (parts ?? []).find((p) => p.filename && p.data?.length)
  if (!file) {
    throw createError({ statusCode: 400, statusMessage: 'No file' })
  }
  const mime = file.type ?? ''
  if (!ALLOWED_DOC_TYPES.includes(mime)) {
    throw createError({ statusCode: 415, statusMessage: `Unsupported document type: ${mime}` })
  }
  // The declared type decides how the file is served later, so a PDF has to
  // be one: it is the only type the browser opens in place.
  if (mime === 'application/pdf' && detectReceiptType(file.data)?.mime !== 'application/pdf') {
    throw createError({ statusCode: 415, statusMessage: 'File is not a PDF' })
  }
  if (file.data.length > MAX_DOC_BYTES) {
    throw createError({ statusCode: 413, statusMessage: 'Document too large (max 25 MB)' })
  }
  const storedName = `${randomUUID()}${extname(file.filename!)}`
  await writeFile(join(uploadsDir(), storedName), file.data)
  // Sanitize the client-supplied name now so the stored value (used later as the
  // email attachment name and in Content-Disposition) can't carry control chars.
  return { storedName, originalName: sanitizeFilename(basename(file.filename!)), mime }
}

// Read a stored upload into a buffer for embedding (e.g. the sender logo in the
// invoice/quote PDF). Returns null when unset or missing, so a gone file never
// breaks the consumer.
export async function readUpload(storedName: string | null | undefined): Promise<Buffer | null> {
  if (!storedName) return null
  const path = join(uploadsDir(), storedName)
  if (!existsSync(path)) return null
  try {
    return await readFile(path)
  } catch {
    return null
  }
}

// A stored image that is about to be drawn into a PDF. One stored before the
// dimension check existed is left out rather than decoded.
export async function readImageUpload(
  storedName: string | null | undefined
): Promise<Buffer | null> {
  const data = await readUpload(storedName)
  return data && isDrawableImage(data) ? data : null
}

export async function deleteUpload(storedName: string | null | undefined): Promise<void> {
  if (!storedName) return
  await rm(join(uploadsDir(), storedName), { force: true })
}

// Remove the files of rows that are already gone. Best effort: a file that
// cannot be removed stays behind as an orphan and must not fail the request.
export async function deleteUploads(storedNames: (string | null | undefined)[]): Promise<void> {
  for (const name of storedNames) {
    try {
      await deleteUpload(name)
    } catch {
      /* orphaned file, not user-facing */
    }
  }
}

export function serveUpload(event: H3Event, storedName: string | null | undefined) {
  if (!storedName) {
    throw createError({ statusCode: 404, statusMessage: 'Not found' })
  }
  const path = join(uploadsDir(), storedName)
  if (!existsSync(path)) {
    throw createError({ statusCode: 404, statusMessage: 'File missing' })
  }
  setHeader(
    event,
    'Content-Type',
    CONTENT_TYPES[extname(storedName).toLowerCase()] ?? 'application/octet-stream'
  )
  // Don't let the browser MIME-sniff a stored file into an executable type.
  setHeader(event, 'X-Content-Type-Options', 'nosniff')
  return sendStream(event, createReadStream(path))
}

// Cap on editor-pasted images so a giant file can't be inlined into the request
// buffer / stored unbounded.
const MAX_EMAIL_IMAGE_BYTES = 5 * 1024 * 1024
// Images are never deleted: the mail a customer received loads them from here,
// and the text of a sent invoice or quote mail is not stored, so nothing in the
// database says which ones are still shown. The store only grows.
// A limit on the whole keeps one account from filling the disk.
const MAX_EMAIL_IMAGES_TOTAL_BYTES = 2 * 1024 * 1024 * 1024

// Save an image dropped/picked in the email editor into the public email-asset
// store; returns the stored name (uuid.ext). Validates type + size.
export async function saveEmailImage(event: H3Event): Promise<string> {
  const parts = await readMultipartFormData(event)
  const file = (parts ?? []).find((p) => p.filename && p.data?.length)
  if (!file) {
    throw createError({ statusCode: 400, statusMessage: 'No file' })
  }
  if (file.data.length > MAX_EMAIL_IMAGE_BYTES) {
    throw createError({ statusCode: 413, statusMessage: 'Image too large (max 5 MB)' })
  }
  const dir = emailAssetsDir()
  const stored = readdirSync(dir).reduce((sum, f) => sum + statSync(join(dir, f)).size, 0)
  if (stored + file.data.length > MAX_EMAIL_IMAGES_TOTAL_BYTES) {
    throw createError({ statusCode: 507, statusMessage: 'The image store is full' })
  }
  const storedName = `${randomUUID()}${sniffedImageExt(file, ALLOWED_IMAGE_TYPES)}`
  await writeFile(join(dir, storedName), file.data)
  return storedName
}

// Serve a public email asset by name. basename() strips any path so the name
// from the URL can't escape the email subdirectory.
export function serveEmailAsset(event: H3Event, name: string | null | undefined) {
  const safe = name ? basename(name) : ''
  const path = safe && join(emailAssetsDir(), safe)
  if (!path || !existsSync(path)) {
    throw createError({ statusCode: 404, statusMessage: 'Not found' })
  }
  setHeader(
    event,
    'Content-Type',
    CONTENT_TYPES[extname(safe).toLowerCase()] ?? 'application/octet-stream'
  )
  setHeader(event, 'X-Content-Type-Options', 'nosniff')
  setHeader(event, 'Cache-Control', 'public, max-age=31536000, immutable')
  return sendStream(event, createReadStream(path))
}
