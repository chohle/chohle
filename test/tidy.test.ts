import { mkdtempSync, readdirSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { runMigrations } from '../server/utils/migrate'
import { pruneEmailImages, pruneTriage } from '../server/utils/tidy'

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

describe('pruneEmailImages', () => {
  const used = '11111111-1111-4111-8111-111111111111.png'
  const unused = '22222222-2222-4222-8222-222222222222.png'
  const fresh = '33333333-3333-4333-8333-333333333333.png'

  it('deletes only old images that no stored text names', () => {
    const db = makeDb()
    const dir = mkdtempSync(join(tmpdir(), 'chohle-images-'))
    const longAgo = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000)
    for (const name of [used, unused, fresh]) writeFileSync(join(dir, name), 'x')
    utimesSync(join(dir, used), longAgo, longAgo)
    utimesSync(join(dir, unused), longAgo, longAgo)

    db.prepare(
      `INSERT INTO inbound_triage (message_id, subject, body_html) VALUES ('m', 's', ?)`
    ).run(`<img src="https://example.ch/api/email-assets/${used}">`)

    expect(pruneEmailImages(db, dir)).toBe(1)
    expect(readdirSync(dir).sort()).toEqual([used, fresh])
  })
})
