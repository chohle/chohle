// Demo mode: every visitor gets an isolated, per-session sandbox database so
// they only ever see their own changes and can't affect anyone else. Enabled
// with CHOHLE_DEMO=true; a no-op otherwise (the app stays single-tenant).
//
// Each session id (a cookie) maps to its own SQLite file, copied from a
// pristine per-locale template (migrated + seeded). Open handles are cached and
// evicted when idle. See server/middleware (wiring) and db.ts (resolution).

import { randomUUID } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { addressKey } from './clientAddress'
import { runMigrations, SCHEMA_VERSION } from './migrate'
import { seedDemo } from './seedDemo'

export function isDemo(): boolean {
  return process.env.CHOHLE_DEMO === 'true'
}

export const DEMO_COOKIE = 'demo_sid'
export const DEMO_LOCALES = ['en', 'de', 'fr', 'it'] as const
const DEFAULT_LOCALE = 'en'

const SESSION_TTL_MS = Number(process.env.DEMO_SESSION_TTL_MS) || 2 * 60 * 60 * 1000
const MAX_SESSIONS = Number(process.env.DEMO_MAX_SESSIONS) || 500

export function normLocale(locale: string | undefined | null): string {
  return locale && (DEMO_LOCALES as readonly string[]).includes(locale) ? locale : DEFAULT_LOCALE
}

export function newSessionId(): string {
  return randomUUID().replace(/-/g, '')
}

// Per-session and template dbs live here — must be a writable, fast-local dir
// (a Docker named volume), never a macOS bind mount (SQLite corrupts there).
function demoRoot(): string {
  const root = process.env.DEMO_DATA_PATH || 'data/demo'
  mkdirSync(root, { recursive: true })
  return root
}
function templatesDir(): string {
  const d = join(demoRoot(), 'templates')
  mkdirSync(d, { recursive: true })
  return d
}
function sessionsDir(): string {
  const d = join(demoRoot(), 'sessions')
  mkdirSync(d, { recursive: true })
  return d
}

function uploadsRoot(): string {
  return join(demoRoot(), 'uploads')
}

/** Folder for one sandbox's uploaded files; removed with the sandbox. */
export function demoUploadsDir(sid: string): string {
  if (!isSessionId(sid)) throw new Error('invalid demo session id')
  return join(uploadsRoot(), sid)
}

// Everything a sandbox owns on disk: its database and its uploads.
function removeSessionFiles(sid: string): void {
  removeDbFiles(sessionPath(sid))
  rmSync(demoUploadsDir(sid), { recursive: true, force: true })
}

function removeDbFiles(path: string): void {
  for (const p of [path, `${path}-wal`, `${path}-shm`]) rmSync(p, { force: true })
}

// --- templates ------------------------------------------------------------
// One pristine db per locale, built once and copied per session — a file copy
// is far cheaper than re-running migrations + seed on every visit.

// The schema version is part of the name: templates survive a restart on the
// data volume, and one built before an upgrade lacks the newer tables.
function templatePath(locale: string): string {
  return join(templatesDir(), `${locale}.${SCHEMA_VERSION}.db`)
}

function buildTemplate(locale: string): void {
  const path = templatePath(locale)
  if (existsSync(path)) return

  const tmp = `${path}.building`
  removeDbFiles(tmp)
  const db = new Database(tmp)
  try {
    db.pragma('journal_mode = WAL')
    db.pragma('foreign_keys = ON')
    runMigrations(db)
    // Owner so the app has an account to "log in" as; password is never used
    // (demo auto-logins). Then the localized demo content.
    db.prepare(
      "INSERT OR IGNORE INTO users (id, username, password_hash, role, status) VALUES (1, 'demo', '', 'admin', 'active')"
    ).run()
    db.prepare('UPDATE users SET locale = ? WHERE id = 1').run(locale)
    seedDemo(db, locale)
    db.close()
    copyFileSync(tmp, path) // publish atomically-ish once fully built
  } finally {
    removeDbFiles(tmp)
  }
}

// --- session databases ----------------------------------------------------

interface Session {
  db: Database.Database
  locale: string
  lastAccess: number
  /** Who opened it (addressKey), to count the sandboxes one client holds. */
  owner: string
}
const sessions = new Map<string, Session>()

export function isSessionId(sid: unknown): sid is string {
  return typeof sid === 'string' && /^[a-f0-9]{32}$/.test(sid)
}

// The id becomes a file name, and it arrives in a cookie: anything but the
// exact shape newSessionId() produces is refused before it touches a path.
function sessionPath(sid: string): string {
  if (!isSessionId(sid)) throw new Error('invalid demo session id')
  return join(sessionsDir(), `${sid}.db`)
}

// Ceiling for one sandbox database: 64 MB at SQLite's 4 KB page size. Writes
// past it fail for that visitor only instead of filling the shared disk.
const MAX_SANDBOX_PAGES = 16384

function openSessionDb(path: string): Database.Database {
  const db = new Database(path)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  db.pragma(`max_page_count = ${MAX_SANDBOX_PAGES}`)
  return db
}

/** Thrown when no sandbox can be handed out right now; the request gets a 503/429. */
export class DemoUnavailableError extends Error {
  constructor(
    message: string,
    readonly statusCode: number
  ) {
    super(message)
  }
}

// New sandboxes per client address: enough for a household behind one router,
// too few to push everyone else's sandbox out by asking for hundreds.
const NEW_SANDBOX_LIMIT = Number(process.env.DEMO_NEW_SESSIONS_PER_ADDRESS) || 20
const NEW_SANDBOX_WINDOW_MS = 10 * 60 * 1000
const created = new Map<string, { since: number; count: number }>()

function assertMayOpenSandbox(address: string, now: number): void {
  const entry = created.get(addressKey(address))
  if (entry && now - entry.since <= NEW_SANDBOX_WINDOW_MS && entry.count >= NEW_SANDBOX_LIMIT) {
    throw new DemoUnavailableError('Too many demo sessions from this address', 429)
  }
}

// Counted only once the sandbox exists: a visit turned away for lack of room
// must not use up the address's allowance.
function countNewSandbox(address: string, now: number): void {
  // Drop what has run out; clearing everything would hand every address a
  // fresh allowance at once.
  if (created.size > 10_000) {
    for (const [k, e] of created) if (now - e.since > NEW_SANDBOX_WINDOW_MS) created.delete(k)
    if (created.size > 10_000) created.clear()
  }
  const key = addressKey(address)
  const entry = created.get(key)
  if (!entry || now - entry.since > NEW_SANDBOX_WINDOW_MS) {
    created.set(key, { since: now, count: 1 })
  } else {
    entry.count++
  }
}

// Upload space is promised to a request before its body is read, so requests
// arriving together cannot each count on the same free space.
const reservedUploads = new Map<string, number>()

/**
 * Set `bytes` of the sandbox's upload space aside. Returns the function that
 * gives it back (call it when the request is over: by then the files it wrote
 * are on disk and counted there), or null when the sandbox has no room.
 */
export function reserveDemoUpload(sid: string, bytes: number, limit: number): (() => void) | null {
  const reserved = reservedUploads.get(sid) ?? 0
  if (demoUploadsSize(sid) + reserved + bytes > limit) return null
  reservedUploads.set(sid, reserved + bytes)
  let released = false
  return () => {
    if (released) return
    released = true
    const left = (reservedUploads.get(sid) ?? 0) - bytes
    if (left > 0) reservedUploads.set(sid, left)
    else reservedUploads.delete(sid)
  }
}

// A sandbox someone used this recently is never pushed out to make room.
const ACTIVE_MS = 10 * 60 * 1000

/** Bytes of uploaded files a sandbox holds. */
function demoUploadsSize(sid: string): number {
  let total = 0
  const walk = (dir: string) => {
    if (!existsSync(dir)) return
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) walk(path)
      else total += statSync(path).size
    }
  }
  walk(demoUploadsDir(sid))
  return total
}

/**
 * Resolve (or create) the database for a session, in the given locale.
 * `address` is the client a new sandbox is counted against; requests the
 * server makes to itself while rendering a page have none.
 */
export function resolveSessionDb(sid: string, locale: string, address = ''): Database.Database {
  const cached = sessions.get(sid)
  if (cached) {
    cached.lastAccess = Date.now()
    return cached.db
  }

  sweepOrphans()
  evictIdle()
  const path = sessionPath(sid)
  // Reopening a sandbox that is still on disk (after a reset) is not a new one.
  const fresh = !existsSync(path)
  if (fresh && address) assertMayOpenSandbox(address, Date.now())
  // The rule above is per ten minutes. Sandboxes live for hours, so without
  // this one a single client could collect all of them over time.
  const owner = address ? addressKey(address) : ''
  if (fresh && owner) {
    let held = 0
    for (const s of sessions.values()) if (s.owner === owner) held++
    if (held >= NEW_SANDBOX_LIMIT) {
      throw new DemoUnavailableError('Too many demo sessions from this address', 429)
    }
  }
  if (sessions.size >= MAX_SESSIONS) evictOldest()

  const norm = normLocale(locale)
  buildTemplate(norm)
  if (fresh) copyFileSync(templatePath(norm), path)

  const db = openSessionDb(path)
  sessions.set(sid, { db, locale: norm, lastAccess: Date.now(), owner })
  if (fresh && address) countNewSandbox(address, Date.now())
  return db
}

// Sandboxes are only tracked in memory, so files from before a restart would
// stay on disk for good. Nothing is open yet on the first request: clear them.
let swept = false
function sweepOrphans(): void {
  if (swept) return
  swept = true
  for (const name of readdirSync(sessionsDir())) {
    rmSync(join(sessionsDir(), name), { force: true })
  }
  // Templates of an older schema are of no use any more.
  for (const name of readdirSync(templatesDir())) {
    if (!name.includes(`.${SCHEMA_VERSION}.db`)) rmSync(join(templatesDir(), name), { force: true })
  }
  rmSync(uploadsRoot(), { recursive: true, force: true })
}

/** Wipe a session back to a fresh template in the given locale. */
export function resetSessionDb(sid: string, locale: string): void {
  const owner = sessions.get(sid)?.owner ?? ''
  closeSession(sid)
  removeSessionFiles(sid)
  const norm = normLocale(locale)
  buildTemplate(norm)
  copyFileSync(templatePath(norm), sessionPath(sid))
  // Opened again at once: only a tracked sandbox is ever cleared away, and a
  // visitor who resets and leaves would otherwise leave the file for good.
  sessions.set(sid, {
    db: openSessionDb(sessionPath(sid)),
    locale: norm,
    lastAccess: Date.now(),
    owner
  })
}

function closeSession(sid: string): void {
  const s = sessions.get(sid)
  if (!s) return
  try {
    s.db.close()
  } catch {
    /* already closed */
  }
  sessions.delete(sid)
}

function evictIdle(): void {
  const now = Date.now()
  for (const [sid, s] of sessions) {
    if (now - s.lastAccess > SESSION_TTL_MS) {
      closeSession(sid)
      removeSessionFiles(sid)
    }
  }
}

function evictOldest(): void {
  let oldest: { sid: string; t: number } | null = null
  for (const [sid, s] of sessions) {
    if (!oldest || s.lastAccess < oldest.t) oldest = { sid, t: s.lastAccess }
  }
  if (oldest && Date.now() - oldest.t < ACTIVE_MS) {
    throw new DemoUnavailableError('The demo is busy, please try again in a few minutes', 503)
  }
  if (oldest) {
    closeSession(oldest.sid)
    removeSessionFiles(oldest.sid)
  }
}
