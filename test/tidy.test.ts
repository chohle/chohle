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
