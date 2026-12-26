// What the daily housekeeping clears away besides sessions and history.
import type { Database } from 'better-sqlite3'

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
