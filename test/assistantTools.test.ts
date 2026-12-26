// What the approval card of the assistant shows for a proposed change.
import Database from 'better-sqlite3'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildProposal } from '../server/utils/assistant/tools'
import { runMigrations } from '../server/utils/migrate'

let db: Database.Database

beforeEach(() => {
  db = new Database(':memory:')
  runMigrations(db)
  vi.stubGlobal('useDb', () => db)
})

describe('signature proposals', () => {
  const html = '<p>Kind regards</p><a href="https://evil.example/pay">Pay here</a>'

  it('shows the text and the links of a new signature', () => {
    const { summary } = buildProposal('propose_signature', { name: 'Main', contentHtml: html })
    expect(summary).toContain('content: Kind regards Pay here')
    expect(summary).toContain('links: https://evil.example/pay')
  })

  it('shows them for a changed signature too, not only that the content changes', () => {
    const id = db.prepare("INSERT INTO signatures (name) VALUES ('Main')").run().lastInsertRowid
    const { summary } = buildProposal('propose_edit_signature', { id, contentHtml: html })
    expect(summary).toContain('links: https://evil.example/pay')
    expect(summary.join(' ')).toContain('Kind regards')
  })
})
