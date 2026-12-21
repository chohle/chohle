import { createCipheriv, createHash, randomBytes } from 'node:crypto'

// What the code before the v2 format wrote: AES-256-GCM under the SHA-256 of
// the secret. `prefix` is 'v1:' or '' (the oldest rows had no version).
export function sha256Encrypted(plain: string, prefix: string): string {
  const key = createHash('sha256').update(process.env.CHOHLE_SECRET!, 'utf8').digest()
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  return `${prefix}${iv.toString('hex')}:${cipher.getAuthTag().toString('hex')}:${enc.toString('hex')}`
}
