// What the daily housekeeping clears away besides sessions and history.
import { readdirSync, statSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'

const DAY_MS = 24 * 60 * 60 * 1000

/** Unassigned mail that was filed or dismissed is forgotten after this long. */
export const TRIAGE_KEEP_DAYS = 90
/** Unassigned mail nobody looked at is dropped after this long. */
export const TRIAGE_PENDING_KEEP_DAYS = 365

/**
 * A handled row only has to stop the next sync from bringing the same mail
 * back, and needs no text for that. After three months it is deleted, mail
 * nobody ever handled after a year.
 *
 * Not while its mailbox could still deliver the mail again: a sync goes on
 * where the last one stopped, and a mailbox that was paused for months starts
 * far back.
 */
export function pruneTriage(db: Database): number {
  db.prepare(
    `UPDATE inbound_triage SET body_html = '', body_text = ''
      WHERE status != 'pending' AND (body_html != '' OR body_text != '')`
  ).run()
  return db
    .prepare(
      `DELETE FROM inbound_triage
        WHERE ((status != 'pending' AND created_at < datetime('now', ?))
            OR (status = 'pending' AND created_at < datetime('now', ?)))
          AND NOT EXISTS (
            SELECT 1 FROM mailboxes m
             WHERE m.id = inbound_triage.mailbox_id
               AND (m.last_sync_at IS NULL
                    OR datetime(m.last_sync_at, '-2 days')
                       <= COALESCE(inbound_triage.sent_at, inbound_triage.created_at)))`
    )
    .run(`-${TRIAGE_KEEP_DAYS} days`, `-${TRIAGE_PENDING_KEEP_DAYS} days`).changes
}

/** An image may sit in an editor for a while before the mail is saved or sent. */
export const UNUSED_IMAGE_KEEP_DAYS = 30

const IMAGE_NAME = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[a-z0-9]{2,5}/gi

/**
 * Deletes the mail images nothing refers to any more. Every text in the
 * database is searched for the names, whichever table it is in, so a new
 * place that stores a mail body is covered without being listed here.
 */
export function pruneEmailImages(db: Database, dir: string, now = Date.now()): number {
  const old = readdirSync(dir).filter((name) => {
    const info = statSync(join(dir, name))
    return info.isFile() && now - info.mtimeMs > UNUSED_IMAGE_KEEP_DAYS * DAY_MS
  })
  if (!old.length) return 0

  const used = new Set<string>()
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
    .all() as Array<{ name: string }>
  for (const { name } of tables) {
    for (const row of db.prepare(`SELECT * FROM "${name}"`).iterate() as Iterable<
      Record<string, unknown>
    >) {
      for (const value of Object.values(row)) {
        if (typeof value !== 'string' || value.length < 36) continue
        for (const found of value.match(IMAGE_NAME) ?? []) used.add(found.toLowerCase())
      }
    }
  }

  let removed = 0
  for (const name of old) {
    if (used.has(name.toLowerCase())) continue
    unlinkSync(join(dir, name))
    removed += 1
  }
  return removed
}
