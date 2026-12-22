// Backups of the books: a consistent copy of the database plus the uploaded
// files, one folder per backup. Taken every night and before a version upgrade
// changes the database. They sit next to the data by default, which protects
// against a bad upgrade, a mistake or a damaged database, but not against the
// loss of the disk: point BACKUP_PATH at another disk or copy the folder away.
import type { Database } from 'better-sqlite3'
import {
  copyFileSync,
  existsSync,
  linkSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'

export type BackupKind = 'nightly' | 'before-upgrade'

export interface Backup {
  name: string
  kind: BackupKind
  /** ISO time the backup was taken. */
  takenAt: string
}

const NAME = /^(\d{4}-\d{2}-\d{2})_(\d{2})(\d{2})(\d{2})_(nightly|before-upgrade)$/
const PARTIAL = '.partial'
/** Upgrade backups kept, whatever the nightly setting says. */
const KEEP_BEFORE_UPGRADE = 3

/** How many nightly backups to keep. 0 switches backups off. Default 7. */
export function backupsToKeep(): number {
  const raw = process.env.CHOHLE_BACKUP_KEEP
  if (raw === undefined || raw === '') return 7
  const n = Number(raw)
  return Number.isInteger(n) && n >= 0 && n <= 365 ? n : 7
}

export function backupDir(): string {
  return (
    process.env.BACKUP_PATH ||
    join(dirname(process.env.DATABASE_PATH || 'data/chohle.db'), 'backups')
  )
}

export function listBackups(dir: string): Backup[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .map((name) => {
      const m = NAME.exec(name)
      return m
        ? { name, kind: m[5] as BackupKind, takenAt: `${m[1]}T${m[2]}:${m[3]}:${m[4]}Z` }
        : null
    })
    .filter((b): b is Backup => b !== null)
    .sort((a, b) => a.name.localeCompare(b.name))
}

function sameFile(a: string, b: string): boolean {
  try {
    const sa = statSync(a)
    const sb = statSync(b)
    // The copy carries the time at millisecond precision; the file system may
    // keep the original's more finely.
    return sa.size === sb.size && Math.abs(sa.mtimeMs - sb.mtimeMs) < 1
  } catch {
    return false
  }
}

/**
 * Copy the uploads into the backup. A file that is unchanged since the
 * previous backup is hard-linked to that backup's copy instead of copied
 * again, so ten backups of the same receipts take the space of one. Backups
 * are never written to after they are made, which is what makes that safe;
 * the live files are never linked, because the app may rewrite them.
 */
function copyTree(from: string, to: string, previous: string | null, skip: Set<string>): void {
  mkdirSync(to, { recursive: true })
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    const src = join(from, entry.name)
    if (skip.has(resolve(src))) continue
    const dest = join(to, entry.name)
    const prev = previous ? join(previous, entry.name) : null
    if (entry.isDirectory()) {
      copyTree(src, dest, prev, skip)
    } else if (entry.isFile()) {
      if (prev && sameFile(src, prev)) {
        try {
          linkSync(prev, dest)
          continue
        } catch {
          /* another file system, or links not supported: copy instead */
        }
      }
      copyFileSync(src, dest)
      // Keep the file's time: it is how the next backup sees it is unchanged.
      const { atime, mtime } = statSync(src)
      utimesSync(dest, atime, mtime)
    }
  }
}

function stamp(now: Date): string {
  const iso = now.toISOString()
  return `${iso.slice(0, 10)}_${iso.slice(11, 19).replaceAll(':', '')}`
}

export interface BackupOptions {
  /** Folder the backups live in. */
  dir: string
  /** The uploads folder, if there is one. */
  uploads?: string
  kind: BackupKind
  now?: Date
}

/**
 * Take a backup. The folder appears under its final name only once it is
 * complete, so a backup that exists can be trusted.
 */
export function createBackup(db: Database, opts: BackupOptions): Backup {
  const name = `${stamp(opts.now ?? new Date())}_${opts.kind}`
  const target = join(opts.dir, name)
  const partial = target + PARTIAL
  // A backup inside the folder it copies would copy itself, without end.
  if (opts.uploads && resolve(opts.dir) === resolve(opts.uploads)) {
    throw new Error('The backup folder (BACKUP_PATH) must not be the uploads folder itself')
  }
  mkdirSync(opts.dir, { recursive: true })
  rmSync(partial, { recursive: true, force: true })
  mkdirSync(partial)
  try {
    // A consistent snapshot even while the app is writing.
    db.prepare('VACUUM INTO ?').run(join(partial, 'chohle.db'))
    if (opts.uploads && existsSync(opts.uploads)) {
      const previous = listBackups(opts.dir).at(-1)
      copyTree(
        opts.uploads,
        join(partial, 'uploads'),
        previous ? join(opts.dir, previous.name, 'uploads') : null,
        // The backups may be kept inside the uploads folder's parent, or the
        // demo sandboxes below it: neither belongs in a backup.
        new Set([resolve(opts.dir)])
      )
    }
    renameSync(partial, target)
  } catch (err) {
    rmSync(partial, { recursive: true, force: true })
    throw err
  }
  return listBackups(opts.dir).find((b) => b.name === name)!
}

/** Delete the oldest backups beyond what is kept, and half-written leftovers. */
export function pruneBackups(dir: string, keepNightly: number): string[] {
  if (!existsSync(dir)) return []
  const removed: string[] = []
  for (const name of readdirSync(dir)) {
    // Only what a backup of ours left behind: the folder may hold other things.
    if (name.endsWith(PARTIAL) && NAME.test(name.slice(0, -PARTIAL.length))) {
      rmSync(join(dir, name), { recursive: true, force: true })
    }
  }
  const all = listBackups(dir)
  const limits: Record<BackupKind, number> = {
    nightly: keepNightly,
    'before-upgrade': KEEP_BEFORE_UPGRADE
  }
  for (const kind of Object.keys(limits) as BackupKind[]) {
    const ofKind = all.filter((b) => b.kind === kind)
    for (const old of ofKind.slice(0, Math.max(0, ofKind.length - limits[kind]))) {
      rmSync(join(dir, old.name), { recursive: true, force: true })
      removed.push(old.name)
    }
  }
  return removed
}
