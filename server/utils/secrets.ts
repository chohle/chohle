// AES-256-GCM symmetric encryption for at-rest secrets (OAuth tokens,
// IMAP passwords, bank connection configs). Keys are derived from
// `process.env.CHOHLE_SECRET` with scrypt, so guessing the secret from a
// leaked database costs real work per attempt even when it is a weak one.
//
// Stored format: `v2:<iv hex>:<authTag hex>:<ciphertext hex>`, one
// self-contained TEXT column with no separate IV storage. Older rows stay
// readable: `v1:` rows and rows without a version prefix used a key that was a
// single SHA-256 of the secret. The startup pass rewrites them as v2. The
// 12-byte IV is generated fresh per encryption (NIST recommends 96 bits for
// GCM); never reused for the same key.
//
// Key rotation: set CHOHLE_SECRET to the new value and CHOHLE_SECRET_PREVIOUS
// to the old one (comma separated if there are several). decryptSecret tries
// the current key first and falls back to the previous keys; GCM's auth tag
// tells us which key matched, so a wrong key can never yield garbage. The
// startup pass in server/plugins/02.rotate-secrets.ts then re-encrypts every
// stored secret with the current key so CHOHLE_SECRET_PREVIOUS can be removed.

import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from 'node:crypto'

const ALGO = 'aes-256-gcm'
const IV_BYTES = 12
const TAG_BYTES = 16
const FORMAT_VERSION = 'v2'
const SHA256_VERSION = 'v1'
const MIN_SECRET_LENGTH = 16

// One configured secret. Its two keys are derived on first use and kept: the
// scrypt key for v2 rows, the SHA-256 key for rows written before v2.
class SecretKey {
  private scrypt: Buffer | null = null
  private sha256: Buffer | null = null
  constructor(private readonly raw: string) {}

  for(parsed: { sha256Key: boolean }): Buffer {
    if (parsed.sha256Key) {
      return (this.sha256 ??= createHash('sha256').update(this.raw, 'utf8').digest())
    }
    return this.current()
  }

  current(): Buffer {
    return (this.scrypt ??= scryptSync(this.raw, KDF_SALT, 32, KDF_PARAMS))
  }
}

// The key has to come out the same on every start, so the salt is a fixed
// label: it separates this use of the secret from any other, nothing more.
const KDF_SALT = 'chohle:at-rest-secrets:v2'
const KDF_PARAMS = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }

interface Keys {
  current: SecretKey
  previous: SecretKey[]
}

// Cache keyed on the raw env values so a change at runtime (tests, or a
// process manager reloading env) is picked up without a restart.
let cached: { signature: string; keys: Keys } | null = null

function previousSecrets(): string[] {
  return (process.env.CHOHLE_SECRET_PREVIOUS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}

function getKeys(): Keys {
  const raw = process.env.CHOHLE_SECRET
  if (!raw || raw.length < MIN_SECRET_LENGTH) {
    throw new Error('CHOHLE_SECRET is required (16+ chars) to encrypt mailbox credentials')
  }
  const previous = previousSecrets()
  const signature = [raw, ...previous].join('\0')
  if (cached?.signature === signature) return cached.keys

  for (const p of previous) {
    if (p.length < MIN_SECRET_LENGTH) {
      throw new Error('every CHOHLE_SECRET_PREVIOUS entry must be 16+ chars')
    }
  }
  const keys: Keys = {
    current: new SecretKey(raw),
    previous: previous.filter((p) => p !== raw).map((p) => new SecretKey(p))
  }
  cached = { signature, keys }
  return keys
}

interface Parsed {
  iv: Buffer
  tag: Buffer
  data: Buffer
  // True for rows written before v2 (v1 or no version prefix): their key is
  // the SHA-256 of the secret and they are due for re-encryption.
  sha256Key: boolean
}

function parseStored(stored: string): Parsed {
  const parts = stored.split(':')
  let sha256Key: boolean
  let segments: string[]
  if (parts.length === 4) {
    if (parts[0] !== FORMAT_VERSION && parts[0] !== SHA256_VERSION) {
      throw new Error(`encrypted secret has unsupported version "${parts[0]}"`)
    }
    sha256Key = parts[0] === SHA256_VERSION
    segments = parts.slice(1)
  } else if (parts.length === 3) {
    sha256Key = true
    segments = parts
  } else {
    throw new Error('encrypted secret is malformed')
  }
  const [ivHex, tagHex, dataHex] = segments
  const iv = hexToBuffer(ivHex)
  const tag = hexToBuffer(tagHex)
  const data = hexToBuffer(dataHex)
  if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES || data.length === 0) {
    throw new Error('encrypted secret is malformed')
  }
  return { iv, tag, data, sha256Key }
}

// Buffer.from(x, 'hex') silently stops at the first non-hex character and
// returns an empty buffer for garbage, so validate the text first.
function hexToBuffer(hex: string | undefined): Buffer {
  if (!hex || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) {
    throw new Error('encrypted secret is malformed')
  }
  return Buffer.from(hex, 'hex')
}

function decryptWith(key: SecretKey, parsed: Parsed): string {
  const decipher = createDecipheriv(ALGO, key.for(parsed), parsed.iv)
  decipher.setAuthTag(parsed.tag)
  return Buffer.concat([decipher.update(parsed.data), decipher.final()]).toString('utf8')
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv(ALGO, getKeys().current.current(), iv)
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return `${FORMAT_VERSION}:${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`
}

export interface DecryptedSecret {
  plain: string
  // True when the stored value should be re-encrypted: it was written with
  // a previous key, or in a format older than v2.
  stale: boolean
}

export function decryptSecretDetailed(stored: string): DecryptedSecret {
  const parsed = parseStored(stored)
  const keys = getKeys()
  try {
    return { plain: decryptWith(keys.current, parsed), stale: parsed.sha256Key }
  } catch (err) {
    if (!keys.previous.length) throw err
  }
  for (const key of keys.previous) {
    try {
      return { plain: decryptWith(key, parsed), stale: true }
    } catch {
      // Wrong key (auth tag mismatch) or tampered data, try the next one.
    }
  }
  throw new Error(
    'encrypted secret could not be decrypted with CHOHLE_SECRET or any CHOHLE_SECRET_PREVIOUS'
  )
}

export function decryptSecret(stored: string): string {
  return decryptSecretDetailed(stored).plain
}

// Why the key configuration is unusable (CHOHLE_SECRET missing or too short,
// a too short CHOHLE_SECRET_PREVIOUS entry), or null when it is fine.
export function secretConfigError(): string | null {
  try {
    getKeys()
    return null
  } catch (err) {
    return err instanceof Error ? err.message : String(err)
  }
}

// `secretIsAvailable` lets the UI surface a helpful "set CHOHLE_SECRET" hint
// instead of failing the first encrypt() call deep in an OAuth callback.
export function secretIsAvailable(): boolean {
  return secretConfigError() === null
}

// True when the stored value is in a format older than the current one.
export function isOutdatedFormat(stored: string): boolean {
  return !stored.startsWith(`${FORMAT_VERSION}:`)
}

// True when the operator is mid rotation (CHOHLE_SECRET_PREVIOUS is set).
export function hasPreviousSecret(): boolean {
  return previousSecrets().length > 0
}
