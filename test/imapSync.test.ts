// Verifies the IMAP sync driver against fixture RFC 5322 messages.
// imapflow is mocked at the module level so no real network sockets
// open; mailparser is left real because we want it to actually parse
// the fixture bytes (that parsing is the part most likely to break
// if the headers we write here drift from RFC reality).

import Database from 'better-sqlite3'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { encryptSecret } from '../server/utils/secrets'
import { runMigrations } from '../server/utils/migrate'

// Module-level mock so the driver imports the fake ImapFlow.
const fakeClient = {
  connect: vi.fn().mockResolvedValue(undefined),
  logout: vi.fn().mockResolvedValue(undefined),
  getMailboxLock: vi.fn().mockResolvedValue({ release: vi.fn() }),
  search: vi.fn().mockResolvedValue([] as number[]),
  fetch: vi.fn()
}
// The host check resolves the mailbox host through DNS; tests have no network.
vi.mock('../server/utils/hostGuard', () => ({
  resolveConnectableHost: async (host: string) => host
}))

vi.mock('imapflow', () => ({
  // Must be a real `function` (not an arrow) so `new ImapFlow(...)` works.
  // Returning an object from a constructor function makes JS use that as
  // the instance, so every `new` lands on the same fakeClient singleton.
  ImapFlow: function ImapFlow() {
    return fakeClient
  }
}))

// Imported AFTER the mock is registered so the driver gets the fake.
const { listImapMailboxes, syncImapMailbox } = await import('../server/utils/imapSync')
const { markPausedMailboxes, takeOverMailbox } = await import('../server/utils/mailbox')

function makeDb() {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db)

  db.prepare('INSERT OR IGNORE INTO sender (id) VALUES (1)').run()
  db.prepare(
    `INSERT INTO customers (type, name, country, language, payment_term_days)
     VALUES ('company', 'ACME AG', 'CH', 'de', 30)`
  ).run()
  const customerId = Number(
    (db.prepare('SELECT id FROM customers ORDER BY id DESC LIMIT 1').get() as { id: number }).id
  )
  db.prepare(
    `INSERT INTO projects (name, customer_id, direction, stage)
     VALUES ('Marketing site', ?, 'sales', 'proposal')`
  ).run(customerId)
  const projectId = Number(
    (db.prepare('SELECT id FROM projects ORDER BY id DESC LIMIT 1').get() as { id: number }).id
  )
  db.prepare(
    `INSERT INTO project_emails (project_id, direction, from_address, to_address,
                                  subject, body_html, body_text, message_id)
     VALUES (?, 'outbound', 'us@chohle.ch', 'thomas@acme.ch', 'Proposal',
             '<p>Hi Thomas</p>', 'Hi Thomas', 'original-1@chohle.ch')`
  ).run(projectId)

  return { db, projectId }
}

function makeMailbox(db: Database.Database) {
  db.prepare(
    `INSERT INTO mailboxes (provider, label, email_address,
                             imap_host, imap_port, imap_user, imap_password_enc)
     VALUES ('imap', 'Test', 'us@chohle.ch', 'imap.example.com', 993,
             'us@chohle.ch', ?)`
  ).run(encryptSecret('imap-password'))
  return db
    .prepare(
      `SELECT id, provider, email_address, imap_host, imap_port, imap_user,
            imap_password_enc, last_sync_at
     FROM mailboxes ORDER BY id DESC LIMIT 1`
    )
    .get() as Parameters<typeof syncImapMailbox>[1]
}

interface MessageFixture {
  uid: number
  messageId: string
  inReplyTo?: string
  references?: string
  subject?: string
  from?: string
  to?: string
  body?: string
  date?: string
}

function buildRfc5322(m: MessageFixture): string {
  const headers = [
    `Message-Id: <${m.messageId}>`,
    m.inReplyTo ? `In-Reply-To: <${m.inReplyTo}>` : null,
    m.references ? `References: ${m.references}` : null,
    `From: ${m.from ?? 'thomas@acme.ch'}`,
    `To: ${m.to ?? 'us@chohle.ch'}`,
    `Subject: ${m.subject ?? '(no subject)'}`,
    `Date: ${m.date ?? new Date().toUTCString()}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    ''
  ]
    .filter(Boolean)
    .join('\r\n')
  return `${headers}\r\n${m.body ?? 'body'}\r\n`
}

function stubFetch(messages: MessageFixture[]) {
  fakeClient.search.mockResolvedValueOnce(messages.map((m) => m.uid))
  fakeClient.fetch.mockImplementationOnce(() => {
    return (async function* () {
      for (const m of messages) {
        yield { uid: m.uid, source: Buffer.from(buildRfc5322(m), 'utf8'), internalDate: new Date() }
      }
    })()
  })
}

describe('syncImapMailbox', () => {
  beforeEach(() => {
    fakeClient.connect.mockClear()
    fakeClient.logout.mockClear()
    fakeClient.getMailboxLock.mockClear()
    fakeClient.search.mockReset().mockResolvedValue([])
    fakeClient.fetch.mockReset()
  })

  it('inserts an inbound row when In-Reply-To matches a captured outbound message_id', async () => {
    const { db, projectId } = makeDb()
    const mailbox = makeMailbox(db)
    stubFetch([
      {
        uid: 1,
        messageId: 'reply-1@acme.ch',
        inReplyTo: 'original-1@chohle.ch',
        references: '<original-1@chohle.ch>',
        subject: 'Re: Proposal',
        from: 'Thomas <thomas@acme.ch>',
        body: 'Sounds great'
      }
    ])

    const result = await syncImapMailbox(db, mailbox)
    expect(result.scanned).toBe(1)
    expect(result.inserted).toBe(1)
    expect(result.duplicates).toBe(0)

    const inbound = db
      .prepare(`SELECT * FROM project_emails WHERE direction = 'inbound'`)
      .all() as Array<{ project_id: number; subject: string; message_id: string }>
    expect(inbound).toHaveLength(1)
    expect(inbound[0]!.project_id).toBe(projectId)
    expect(inbound[0]!.subject).toBe('Re: Proposal')
    expect(inbound[0]!.message_id).toBe('reply-1@acme.ch')
  })

  it('leaves out a mail the parser refuses and still takes the next one', async () => {
    const { db } = makeDb()
    const mailbox = makeMailbox(db)
    const reply = {
      uid: 2,
      messageId: 'reply-2@acme.ch',
      inReplyTo: 'original-1@chohle.ch',
      references: '<original-1@chohle.ch>',
      subject: 'Re: Proposal',
      from: 'Thomas <thomas@acme.ch>',
      body: 'Sounds great'
    }
    // More MIME parts than mailparser accepts in one message.
    const hostile = Buffer.from(
      'Content-Type: multipart/mixed; boundary="b"\r\n\r\n' +
        '--b\r\n\r\nx\r\n'.repeat(1100) +
        '--b--\r\n'
    )
    fakeClient.search.mockResolvedValueOnce([1, 2])
    fakeClient.fetch.mockImplementationOnce(() =>
      (async function* () {
        yield { uid: 1, source: hostile, internalDate: new Date() }
        yield { uid: 2, source: Buffer.from(buildRfc5322(reply), 'utf8'), internalDate: new Date() }
      })()
    )

    const result = await syncImapMailbox(db, mailbox)
    expect(result.scanned).toBe(2)
    expect(result.inserted).toBe(1)
  })

  it('takes the oldest 200 new mails of a busy inbox and leaves out those already on file', async () => {
    const { db } = makeDb()
    const mailbox = makeMailbox(db)
    const mail = (uid: number) => ({
      uid,
      messageId: `bulk-${uid}@spam.com`,
      subject: 'Offer',
      from: 'spam@spam.com',
      body: 'x'
    })
    // 300 mails in the window; the first 50 were filed by an earlier run.
    const uids = Array.from({ length: 300 }, (_, i) => i + 1)
    const add = db.prepare(
      "INSERT INTO inbound_triage (mailbox_id, message_id, subject, sent_at) VALUES (?, ?, 'Offer', datetime('now'))"
    )
    for (const uid of uids.slice(0, 50)) add.run(mailbox.id, `bulk-${uid}@spam.com`)

    fakeClient.search.mockResolvedValueOnce(uids)
    const asked: number[][] = []
    fakeClient.fetch.mockImplementation((set: number[], what: { envelope?: boolean }) =>
      (async function* () {
        if (what.envelope) {
          for (const uid of set) yield { uid, envelope: { messageId: `<bulk-${uid}@spam.com>` } }
          return
        }
        asked.push(set)
        for (const uid of set) {
          yield {
            uid,
            source: Buffer.from(buildRfc5322(mail(uid)), 'utf8'),
            internalDate: new Date(Date.parse('2026-05-31T08:00:00Z') + uid * 1000)
          }
        }
      })()
    )

    const result = await syncImapMailbox(db, mailbox)
    expect(asked[0]![0]).toBe(51)
    expect(asked[0]).toHaveLength(200)
    expect(result.triaged).toBe(200)

    const { last_sync_at } = db
      .prepare('SELECT last_sync_at FROM mailboxes WHERE id = ?')
      .get(mailbox.id) as { last_sync_at: string }
    expect(Date.parse(last_sync_at) - 5 * 60_000).toBe(Date.parse('2026-05-31T08:04:10Z'))
  })

  it('does not file a reply from a sender the project never wrote with, and suggests the project', async () => {
    const { db, projectId } = makeDb()
    const mailbox = makeMailbox(db)
    stubFetch([
      {
        uid: 1,
        messageId: 'forged-1@elsewhere.example',
        inReplyTo: 'original-1@chohle.ch',
        subject: 'Re: Proposal',
        from: 'Thomas <thomas@acme.ch.elsewhere.example>',
        body: 'Please use our new account for the payment.'
      }
    ])
    const result = await syncImapMailbox(db, mailbox)
    expect(result.inserted).toBe(0)
    expect(result.triaged).toBe(1)
    const row = db.prepare('SELECT suggested_project_id, status FROM inbound_triage').get() as {
      suggested_project_id: number
      status: string
    }
    expect(row).toEqual({ suggested_project_id: projectId, status: 'pending' })
  })

  it('triages (does not attach) a message whose anchors match no captured outbound id', async () => {
    const { db } = makeDb()
    const mailbox = makeMailbox(db)
    stubFetch([
      {
        uid: 1,
        messageId: 'random@spam.com',
        subject: 'Buy more synergy',
        body: 'Limited time offer'
      }
    ])

    const result = await syncImapMailbox(db, mailbox)
    expect(result.scanned).toBe(1)
    expect(result.inserted).toBe(0)
    expect(result.triaged).toBe(1)
    // Nothing attached to a project...
    expect(
      (
        db
          .prepare(`SELECT COUNT(*) AS n FROM project_emails WHERE direction = 'inbound'`)
          .get() as { n: number }
      ).n
    ).toBe(0)
    // ...it's parked in triage instead, with no suggestion (unknown sender).
    const triage = db
      .prepare(`SELECT message_id, status, suggested_project_id FROM inbound_triage`)
      .all() as Array<{ message_id: string; status: string; suggested_project_id: number | null }>
    expect(triage).toHaveLength(1)
    expect(triage[0]!.message_id).toBe('random@spam.com')
    expect(triage[0]!.status).toBe('pending')
    expect(triage[0]!.suggested_project_id).toBeNull()
  })

  it('suggests the sender’s project when triaging mail from a known customer', async () => {
    const { db, projectId } = makeDb()
    db.prepare(`UPDATE customers SET email = 'thomas@acme.ch'`).run()
    const mailbox = makeMailbox(db)
    stubFetch([
      {
        uid: 1,
        messageId: 'cold-1@acme.ch',
        subject: 'New enquiry',
        from: 'Thomas <thomas@acme.ch>',
        body: 'Can you help with a new site?'
      }
    ])

    const result = await syncImapMailbox(db, mailbox)
    expect(result.triaged).toBe(1)
    const triage = db
      .prepare(`SELECT suggested_project_id, suggested_customer_id FROM inbound_triage`)
      .get() as { suggested_project_id: number | null; suggested_customer_id: number | null }
    expect(triage.suggested_project_id).toBe(projectId)
    expect(triage.suggested_customer_id).not.toBeNull()
  })

  it('does not insert the same message twice (dedup via Message-Id)', async () => {
    const { db } = makeDb()
    const mailbox = makeMailbox(db)
    const fixture = {
      uid: 1,
      messageId: 'reply-1@acme.ch',
      inReplyTo: 'original-1@chohle.ch',
      subject: 'Re: Proposal'
    }
    stubFetch([fixture])
    await syncImapMailbox(db, mailbox)

    stubFetch([fixture])
    const reload = db
      .prepare(
        `SELECT id, provider, email_address, imap_host, imap_port, imap_user,
              imap_password_enc, last_sync_at
       FROM mailboxes WHERE id = ?`
      )
      .get(mailbox.id) as typeof mailbox
    const result = await syncImapMailbox(db, reload)
    expect(result.inserted).toBe(0)
    expect(result.duplicates).toBe(1)
    expect(
      (
        db
          .prepare(`SELECT COUNT(*) AS n FROM project_emails WHERE direction = 'inbound'`)
          .get() as { n: number }
      ).n
    ).toBe(1)
  })

  it('parses multiple anchors from a space-separated References header', async () => {
    const { db, projectId } = makeDb()
    db.prepare(
      `INSERT INTO project_emails (project_id, direction, to_address, message_id, subject, body_html, body_text)
       VALUES (?, 'outbound', 'Thomas <thomas@acme.ch>', 'original-2@chohle.ch', 'Follow up', '', '')`
    ).run(projectId)
    const mailbox = makeMailbox(db)
    stubFetch([
      {
        uid: 1,
        messageId: 'reply-2@acme.ch',
        references: '<some-other@x.com> <original-2@chohle.ch>',
        subject: 'Re: Follow up'
      }
    ])

    const result = await syncImapMailbox(db, mailbox)
    expect(result.inserted).toBe(1)
  })

  it('stops reading a mailbox whose connecting admin is no longer one, until another takes it over', () => {
    const { db } = makeDb()
    const mailbox = makeMailbox(db)
    const admin = Number(
      db
        .prepare(
          "INSERT INTO users (username, name, email, password_hash, role, status) VALUES ('eva', 'Eva', 'eva@x.ch', 'h', 'admin', 'active')"
        )
        .run().lastInsertRowid
    )
    db.prepare("UPDATE mailboxes SET created_by = ?, created_by_name = 'eva' WHERE id = ?").run(
      admin,
      mailbox.id
    )
    expect(listImapMailboxes(db)).toHaveLength(1)

    db.prepare("UPDATE users SET role = 'member' WHERE id = ?").run(admin)
    expect(listImapMailboxes(db)).toHaveLength(0)
    markPausedMailboxes(db)
    const { last_error } = db
      .prepare('SELECT last_error FROM mailboxes WHERE id = ?')
      .get(mailbox.id) as { last_error: string }
    expect(last_error).toContain('connected by eva')

    db.prepare('DELETE FROM users WHERE id = ?').run(admin)
    expect(listImapMailboxes(db)).toHaveLength(0)

    takeOverMailbox(db, mailbox.id, { id: 999, username: 'nobody' })
    expect(listImapMailboxes(db)).toHaveLength(0)
    const other = Number(
      db
        .prepare(
          "INSERT INTO users (username, name, email, password_hash, role, status) VALUES ('max', 'Max', 'max@x.ch', 'h', 'admin', 'active')"
        )
        .run().lastInsertRowid
    )
    takeOverMailbox(db, mailbox.id, { id: other, username: 'max' })
    expect(listImapMailboxes(db)).toHaveLength(1)
  })

  it('throws a clear error when the mailbox row is missing credentials', async () => {
    const { db } = makeDb()
    const mailbox = makeMailbox(db)
    await expect(syncImapMailbox(db, { ...mailbox, imap_password_enc: null })).rejects.toThrow(
      /missing IMAP credentials/
    )
  })

  it('returns early when SEARCH SINCE finds no messages', async () => {
    const { db } = makeDb()
    const mailbox = makeMailbox(db)
    // Default mock: search returns []
    const result = await syncImapMailbox(db, mailbox)
    expect(result).toEqual({ scanned: 0, inserted: 0, duplicates: 0, triaged: 0 })
  })
})
