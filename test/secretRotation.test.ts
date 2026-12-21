import { createCipheriv, createHash, randomBytes } from 'node:crypto'
import Database from 'better-sqlite3'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { runMigrations } from '../server/utils/migrate'
import { hasOutdatedSecrets, rotateStoredSecrets } from '../server/utils/secretRotation'
import { decryptSecret, encryptSecret } from '../server/utils/secrets'

const OLD_SECRET = 'old-secret-before-rotation-1234'
const NEW_SECRET = 'new-secret-after-rotation-5678'

// What the code before v2 wrote: AES-256-GCM under SHA-256 of the secret.
function sha256Encrypted(plain: string, prefix: string): string {
  const key = createHash('sha256').update(process.env.CHOHLE_SECRET!, 'utf8').digest()
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  return `${prefix}${iv.toString('hex')}:${cipher.getAuthTag().toString('hex')}:${enc.toString('hex')}`
}

function freshDb() {
  const db = new Database(':memory:')
  runMigrations(db)
  return db
}

describe('rotateStoredSecrets', () => {
  it('upgrades v1 rows to the current format without a previous key', () => {
    const db = freshDb()
    expect(hasOutdatedSecrets(db)).toBe(false)
    db.prepare(`INSERT INTO mailboxes (provider, imap_password_enc) VALUES ('imap', ?)`).run(
      sha256Encrypted('imap-pass', 'v1:')
    )
    expect(hasOutdatedSecrets(db)).toBe(true)

    expect(rotateStoredSecrets(db)).toEqual({ checked: 1, rotated: 1, failed: 0 })
    const row = db.prepare('SELECT imap_password_enc AS v FROM mailboxes').get() as { v: string }
    expect(row.v.startsWith('v2:')).toBe(true)
    expect(decryptSecret(row.v)).toBe('imap-pass')
    expect(hasOutdatedSecrets(db)).toBe(false)
  })

  const originalSecret = process.env.CHOHLE_SECRET

  afterEach(() => {
    if (originalSecret === undefined) delete process.env.CHOHLE_SECRET
    else process.env.CHOHLE_SECRET = originalSecret
    delete process.env.CHOHLE_SECRET_PREVIOUS
    vi.restoreAllMocks()
  })

  it('re-encrypts every column written with the previous key or in legacy format', () => {
    const db = freshDb()
    process.env.CHOHLE_SECRET = OLD_SECRET
    db.prepare(
      `INSERT INTO mailboxes (provider, access_token_enc, refresh_token_enc, provider_client_secret_enc)
       VALUES ('gmail', ?, ?, ?)`
    ).run(encryptSecret('access'), encryptSecret('refresh'), encryptSecret('client-secret'))
    // IMAP row with a NULL token column and a legacy formatted password.
    db.prepare(`INSERT INTO mailboxes (provider, imap_password_enc) VALUES ('imap', ?)`).run(
      sha256Encrypted('imap-pass', '')
    )
    db.prepare(
      `INSERT INTO bank_connections (iban, provider, status, config) VALUES ('CH1', 'folder', 'active', ?)`
    ).run(encryptSecret(JSON.stringify({ dir: '/in' })))

    process.env.CHOHLE_SECRET = NEW_SECRET
    process.env.CHOHLE_SECRET_PREVIOUS = OLD_SECRET
    expect(rotateStoredSecrets(db)).toEqual({ checked: 5, rotated: 5, failed: 0 })

    // Everything is readable with the new key alone, in the current format.
    delete process.env.CHOHLE_SECRET_PREVIOUS
    const rows = db
      .prepare(
        'SELECT access_token_enc, refresh_token_enc, imap_password_enc, provider_client_secret_enc FROM mailboxes ORDER BY id'
      )
      .all() as Record<string, string | null>[]
    expect(decryptSecret(rows[0]!.access_token_enc!)).toBe('access')
    expect(decryptSecret(rows[0]!.refresh_token_enc!)).toBe('refresh')
    expect(decryptSecret(rows[0]!.provider_client_secret_enc!)).toBe('client-secret')
    expect(rows[0]!.imap_password_enc).toBeNull()
    expect(rows[1]!.imap_password_enc!.startsWith('v2:')).toBe(true)
    expect(decryptSecret(rows[1]!.imap_password_enc!)).toBe('imap-pass')
    const conn = db.prepare('SELECT config FROM bank_connections').get() as { config: string }
    expect(JSON.parse(decryptSecret(conn.config))).toEqual({ dir: '/in' })

    // Second run is a no-op.
    expect(rotateStoredSecrets(db)).toEqual({ checked: 5, rotated: 0, failed: 0 })
  })

  it('leaves rows it cannot decrypt untouched and reports them', () => {
    const db = freshDb()
    process.env.CHOHLE_SECRET = 'a-key-nobody-remembers-anymore'
    const orphan = encryptSecret('lost')
    process.env.CHOHLE_SECRET = OLD_SECRET
    const fine = encryptSecret('fine')
    db.prepare(
      `INSERT INTO mailboxes (provider, access_token_enc, refresh_token_enc) VALUES ('outlook', ?, ?)`
    ).run(orphan, fine)

    process.env.CHOHLE_SECRET = NEW_SECRET
    process.env.CHOHLE_SECRET_PREVIOUS = OLD_SECRET
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(rotateStoredSecrets(db)).toEqual({ checked: 2, rotated: 1, failed: 1 })
    expect(error).toHaveBeenCalledOnce()
    expect(String(error.mock.calls[0]![0])).toMatch(/mailboxes\.access_token_enc row 1/)

    const row = db.prepare('SELECT access_token_enc, refresh_token_enc FROM mailboxes').get() as {
      access_token_enc: string
      refresh_token_enc: string
    }
    expect(row.access_token_enc).toBe(orphan)
    expect(decryptSecret(row.refresh_token_enc)).toBe('fine')
  })

  it('does nothing on an empty database', () => {
    process.env.CHOHLE_SECRET = NEW_SECRET
    process.env.CHOHLE_SECRET_PREVIOUS = OLD_SECRET
    expect(rotateStoredSecrets(freshDb())).toEqual({ checked: 0, rotated: 0, failed: 0 })
  })
})
