import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { runMigrations } from '../server/utils/migrate'
import { pruneTriage } from '../server/utils/tidy'

function makeDb() {
  const db = new Database(':memory:')
  runMigrations(db)
  return db
}

describe('pruneTriage', () => {
  it('forgets handled mail after three months and unhandled mail after a year', () => {
    const db = makeDb()
    const add = db.prepare(
      `INSERT INTO inbound_triage (message_id, subject, status, created_at)
       VALUES (?, 'x', ?, datetime('now', ?))`
    )
    add.run('new-dismissed', 'dismissed', '-10 days')
    add.run('old-dismissed', 'dismissed', '-100 days')
    add.run('old-assigned', 'assigned', '-100 days')
    add.run('old-pending', 'pending', '-100 days')
    add.run('ancient-pending', 'pending', '-400 days')

    expect(pruneTriage(db)).toBe(3)
    const left = db.prepare('SELECT message_id FROM inbound_triage ORDER BY id').all()
    expect(left).toEqual([{ message_id: 'new-dismissed' }, { message_id: 'old-pending' }])
  })

  it('takes the text off rows that were handled before text was dropped', () => {
    const db = makeDb()
    const add = db.prepare(
      "INSERT INTO inbound_triage (message_id, subject, status, body_html, body_text) VALUES (?, 'x', ?, '<p>a</p>', 'a')"
    )
    add.run('handled', 'dismissed')
    add.run('waiting', 'pending')
    pruneTriage(db)
    expect(
      db.prepare('SELECT message_id, body_html, body_text FROM inbound_triage ORDER BY id').all()
    ).toEqual([
      { message_id: 'handled', body_html: '', body_text: '' },
      { message_id: 'waiting', body_html: '<p>a</p>', body_text: 'a' }
    ])
  })

  it('keeps a row while its mailbox could still deliver the mail again', () => {
    const db = makeDb()
    const mailbox = (lastSync: string | null) =>
      Number(
        db
          .prepare(
            "INSERT INTO mailboxes (provider, label, email_address, last_sync_at) VALUES ('imap', 'x', 'x@x.ch', ?)"
          )
          .run(lastSync).lastInsertRowid
      )
    const add = db.prepare(
      `INSERT INTO inbound_triage (mailbox_id, message_id, subject, status, sent_at, created_at)
       VALUES (?, ?, 'x', 'dismissed', datetime('now', '-100 days'), datetime('now', '-100 days'))`
    )
    // Paused since before the mail came: the next sync starts before it.
    add.run(mailbox(new Date(Date.now() - 120 * 86_400_000).toISOString()), 'paused')
    add.run(mailbox(null), 'never-synced')
    add.run(mailbox(new Date().toISOString()), 'in-step')

    expect(pruneTriage(db)).toBe(1)
    const left = db.prepare('SELECT message_id FROM inbound_triage ORDER BY id').all()
    expect(left).toEqual([{ message_id: 'paused' }, { message_id: 'never-synced' }])
  })
})
