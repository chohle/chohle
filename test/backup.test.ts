import Database from 'better-sqlite3'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { backupsToKeep, createBackup, listBackups, pruneBackups } from '../server/utils/backup'
import { pendingMigrations, runMigrations, SCHEMA_VERSION } from '../server/utils/migrate'

let root: string
let db: Database.Database
let uploads: string
let dir: string
const at = (iso: string) => new Date(iso)

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'chohle-backup-test-'))
  uploads = join(root, 'uploads')
  dir = join(root, 'backups')
  mkdirSync(join(uploads, 'email'), { recursive: true })
  writeFileSync(join(uploads, 'receipt.pdf'), 'receipt')
  writeFileSync(join(uploads, 'email', 'logo.png'), 'logo')
  db = new Database(join(root, 'chohle.db'))
  db.pragma('journal_mode = WAL')
  db.exec("CREATE TABLE t (v TEXT); INSERT INTO t VALUES ('one')")
})

afterEach(() => {
  db.close()
  rmSync(root, { recursive: true, force: true })
  vi.unstubAllEnvs()
})

describe('createBackup', () => {
  it('copies the database as it is now, and the uploads', () => {
    const backup = createBackup(db, {
      dir,
      uploads,
      kind: 'nightly',
      now: at('2026-03-01T02:00:00Z')
    })
    expect(backup).toEqual({
      name: '2026-03-01_020000_nightly',
      kind: 'nightly',
      takenAt: '2026-03-01T02:00:00Z'
    })
    db.exec("INSERT INTO t VALUES ('later')")

    const copy = new Database(join(dir, backup.name, 'chohle.db'), { readonly: true })
    expect(copy.prepare('SELECT v FROM t').all()).toEqual([{ v: 'one' }])
    copy.close()
    expect(readFileSync(join(dir, backup.name, 'uploads', 'receipt.pdf'), 'utf8')).toBe('receipt')
    expect(readFileSync(join(dir, backup.name, 'uploads', 'email', 'logo.png'), 'utf8')).toBe(
      'logo'
    )
  })

  it('shares unchanged files with the previous backup, never with the live file', () => {
    const first = createBackup(db, {
      dir,
      uploads,
      kind: 'nightly',
      now: at('2026-03-01T02:00:00Z')
    })
    const second = createBackup(db, {
      dir,
      uploads,
      kind: 'nightly',
      now: at('2026-03-02T02:00:00Z')
    })
    const a = statSync(join(dir, first.name, 'uploads', 'receipt.pdf'))
    const b = statSync(join(dir, second.name, 'uploads', 'receipt.pdf'))
    expect(b.ino).toBe(a.ino)
    expect(statSync(join(uploads, 'receipt.pdf')).ino).not.toBe(a.ino)

    // Rewriting the live file leaves every backup as it was.
    writeFileSync(join(uploads, 'receipt.pdf'), 'changed and longer')
    const third = createBackup(db, {
      dir,
      uploads,
      kind: 'nightly',
      now: at('2026-03-03T02:00:00Z')
    })
    expect(readFileSync(join(dir, first.name, 'uploads', 'receipt.pdf'), 'utf8')).toBe('receipt')
    expect(readFileSync(join(dir, third.name, 'uploads', 'receipt.pdf'), 'utf8')).toBe(
      'changed and longer'
    )
  })

  it('does not back up the backups when they live inside the uploads folder', () => {
    const inside = join(uploads, 'backups')
    createBackup(db, { dir: inside, uploads, kind: 'nightly', now: at('2026-03-01T02:00:00Z') })
    const second = createBackup(db, {
      dir: inside,
      uploads,
      kind: 'nightly',
      now: at('2026-03-02T02:00:00Z')
    })
    expect(() => statSync(join(inside, second.name, 'uploads', 'backups'))).toThrow()
  })

  it('leaves nothing behind when it fails', () => {
    db.close()
    expect(() => createBackup(db, { dir, uploads, kind: 'nightly' })).toThrow()
    expect(listBackups(dir)).toEqual([])
    db = new Database(join(root, 'chohle.db'))
  })
})

describe('pruneBackups', () => {
  it('keeps the newest nightly backups and the last three upgrade backups', () => {
    for (let d = 1; d <= 5; d++) {
      createBackup(db, { dir, kind: 'nightly', now: at(`2026-03-0${d}T02:00:00Z`) })
      createBackup(db, { dir, kind: 'before-upgrade', now: at(`2026-03-0${d}T09:00:00Z`) })
    }
    mkdirSync(join(dir, '2026-03-09_020000_nightly.partial'))
    mkdirSync(join(dir, 'my-own-folder'))

    const removed = pruneBackups(dir, 2)
    expect(removed.sort()).toEqual([
      '2026-03-01_020000_nightly',
      '2026-03-01_090000_before-upgrade',
      '2026-03-02_020000_nightly',
      '2026-03-02_090000_before-upgrade',
      '2026-03-03_020000_nightly'
    ])
    expect(listBackups(dir).map((b) => b.name)).toEqual([
      '2026-03-03_090000_before-upgrade',
      '2026-03-04_020000_nightly',
      '2026-03-04_090000_before-upgrade',
      '2026-03-05_020000_nightly',
      '2026-03-05_090000_before-upgrade'
    ])
    // Not ours: left alone. Half-written: gone.
    expect(statSync(join(dir, 'my-own-folder')).isDirectory()).toBe(true)
    expect(() => statSync(join(dir, '2026-03-09_020000_nightly.partial'))).toThrow()
  })
})

describe('backupsToKeep', () => {
  it('defaults to 7, takes a number and falls back on nonsense', () => {
    expect(backupsToKeep()).toBe(7)
    vi.stubEnv('CHOHLE_BACKUP_KEEP', '0')
    expect(backupsToKeep()).toBe(0)
    vi.stubEnv('CHOHLE_BACKUP_KEEP', '30')
    expect(backupsToKeep()).toBe(30)
    vi.stubEnv('CHOHLE_BACKUP_KEEP', 'many')
    expect(backupsToKeep()).toBe(7)
  })
})

describe('safety of the backup folder', () => {
  it('refuses to back up into the uploads folder itself', () => {
    expect(() => createBackup(db, { dir: uploads, uploads, kind: 'nightly' })).toThrow(
      /uploads folder/
    )
    expect(listBackups(uploads)).toEqual([])
    // A folder below the uploads is fine, and is not copied into itself.
    const inside = join(uploads, 'backups')
    createBackup(db, { dir: inside, uploads, kind: 'nightly', now: at('2026-03-01T02:00:00Z') })
    expect(existsSync(join(inside, '2026-03-01_020000_nightly', 'uploads', 'receipt.pdf'))).toBe(
      true
    )
    expect(existsSync(join(inside, '2026-03-01_020000_nightly', 'uploads', 'backups'))).toBe(false)
  })

  it('clears away only its own half-written backups', () => {
    mkdirSync(join(dir, '2026-03-01_020000_nightly.partial'), { recursive: true })
    mkdirSync(join(dir, 'transfer.partial'))
    writeFileSync(join(dir, 'transfer.partial', 'mine.txt'), 'not a backup')
    pruneBackups(dir, 7)
    expect(existsSync(join(dir, '2026-03-01_020000_nightly.partial'))).toBe(false)
    expect(readFileSync(join(dir, 'transfer.partial', 'mine.txt'), 'utf8')).toBe('not a backup')
  })
})

describe('pendingMigrations', () => {
  it('is empty for a new database, so a first start takes no backup', () => {
    const fresh = new Database(':memory:')
    expect(pendingMigrations(fresh)).toEqual([])
    fresh.exec('CREATE TABLE schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT)')
    expect(pendingMigrations(fresh)).toEqual([])
  })

  it('is empty once everything has run', () => {
    const current = new Database(':memory:')
    runMigrations(current)
    expect(pendingMigrations(current)).toEqual([])
  })

  it('names what an older database still has to run', () => {
    const old = new Database(':memory:')
    runMigrations(old)
    old.prepare('DELETE FROM schema_migrations WHERE name = ?').run(SCHEMA_VERSION)
    expect(pendingMigrations(old)).toEqual([SCHEMA_VERSION])
  })
})
