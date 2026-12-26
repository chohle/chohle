// Inbound triage: the holding area for synced inbound mail that doesn't thread
// to any project (no In-Reply-To / References match against a Message-ID we
// captured). Rather than dropping it — losing cold inbound and header-stripped
// replies — the sync drivers park it here with a SUGGESTED project derived from
// the sender address. The suggestion is never auto-applied; a human assigns it
// from the triage UI. This preserves the zero-mis-file guarantee: nothing
// attaches to a project automatically except a real header-threaded reply.

import type { Database } from 'better-sqlite3'

export interface TriageInput {
  mailboxId: number
  messageId: string | null
  inReplyTo: string | null
  referencesIds: string | null
  fromAddress: string | null
  toAddress: string | null
  subject: string
  bodyHtml: string
  bodyText: string
  sentAt: string
  /** The project its references point at, when the sender is not known there. */
  suggestProjectId?: number | null
}

// Pull the bare address out of a "Display Name <a@b.com>" (or already-bare)
// From header, validating it looks like an email.
export function extractEmail(addr: string | null): string | null {
  if (!addr) return null
  const angled = addr.match(/<([^<>]+)>/)
  // Without brackets the name may follow as a comment: a@b.ch (Anna).
  const raw = (angled?.[1] ?? addr.replace(/\([^()]*\)/g, '')).trim()
  // 320 is the longest valid address; the check below is slow on a long one.
  return raw.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw) ? raw : null
}

// Every inbound Message-ID we've already handled — attached to a project OR
// already sitting in triage (any status). The sync drivers seed their dedup
// set from this so a message is processed once and tombstoned rows (assigned /
// dismissed) never reappear.
export function loadHandledInboundIds(db: Database): Set<string> {
  const rows = db
    .prepare(
      `SELECT message_id FROM project_emails WHERE direction = 'inbound' AND message_id IS NOT NULL
       UNION
       SELECT message_id FROM inbound_triage WHERE message_id IS NOT NULL`
    )
    .all() as Array<{ message_id: string }>
  return new Set(rows.map((r) => r.message_id))
}

// Suggest a project for an unmatched inbound from its sender address. Exact
// (case-insensitive) email match against customers only — never fuzzy, never
// auto-applied. Prefers a single non-completed project, else the most recently
// touched one. Returns nulls when the sender is unknown or has no projects.
function suggestProject(
  db: Database,
  fromAddress: string | null
): { customerId: number | null; projectId: number | null } {
  const email = extractEmail(fromAddress)
  if (!email) return { customerId: null, projectId: null }

  const customer = db
    .prepare(`SELECT id FROM customers WHERE lower(email) = lower(?) LIMIT 1`)
    .get(email) as { id: number } | undefined
  if (!customer) return { customerId: null, projectId: null }

  const project = db
    .prepare(
      `SELECT id FROM projects WHERE customer_id = ?
       ORDER BY (stage = 'completed') ASC, updated_at DESC LIMIT 1`
    )
    .get(customer.id) as { id: number } | undefined

  return { customerId: customer.id, projectId: project?.id ?? null }
}

/**
 * True when the sender already belongs to the project's correspondence: the
 * customer's address, an address a mail of the project was sent to, or one an
 * earlier filed mail came from.
 */
export function knownCorrespondent(
  db: Database,
  projectId: number,
  fromAddress: string | null
): boolean {
  const email = extractEmail(fromAddress)?.toLowerCase()
  if (!email) return false
  const customer = db
    .prepare(
      `SELECT c.email FROM projects p JOIN customers c ON c.id = p.customer_id WHERE p.id = ?`
    )
    .get(projectId) as { email: string | null } | undefined
  if (customer?.email?.trim().toLowerCase() === email) return true
  const rows = db
    .prepare(
      `SELECT direction, from_address, to_address FROM project_emails
       WHERE project_id = ? AND (instr(lower(coalesce(to_address, '')), ?) > 0
                                 OR instr(lower(coalesce(from_address, '')), ?) > 0)`
    )
    .all(projectId, email, email) as Array<{
    direction: string
    from_address: string | null
    to_address: string | null
  }>
  // The address as a whole, not as part of a longer one (a@x.ch in aa@x.ch).
  const among = (list: string | null) =>
    (list ?? '').split(/[,;]/).some((part) => extractEmail(part)?.toLowerCase() === email)
  return rows.some((r) =>
    r.direction === 'outbound' ? among(r.to_address) : among(r.from_address)
  )
}

// Park an unmatched inbound message in the triage queue with its suggestion.
// OR IGNORE on the unique message_id index makes this idempotent across
// overlapping runs. Returns 'duplicate' when the row already existed.
export function triageInbound(db: Database, input: TriageInput): 'triaged' | 'duplicate' {
  let { customerId, projectId } = suggestProject(db, input.fromAddress)
  if (input.suggestProjectId) {
    const row = db
      .prepare('SELECT customer_id FROM projects WHERE id = ?')
      .get(input.suggestProjectId) as { customer_id: number | null } | undefined
    if (row) {
      projectId = input.suggestProjectId
      customerId = row.customer_id
    }
  }
  const info = db
    .prepare(
      `INSERT OR IGNORE INTO inbound_triage
         (mailbox_id, message_id, in_reply_to, references_ids, from_address, to_address,
          subject, body_html, body_text, sent_at, suggested_customer_id, suggested_project_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      input.mailboxId,
      input.messageId,
      input.inReplyTo,
      input.referencesIds,
      input.fromAddress,
      input.toAddress,
      input.subject,
      input.bodyHtml,
      input.bodyText,
      input.sentAt,
      customerId,
      projectId
    )
  return info.changes > 0 ? 'triaged' : 'duplicate'
}

// Strip leading Re:/Fwd:/Aw:/Wg: so a reply groups with the message it answers.
// Server-side mirror of the client's stripRePrefix (app/utils/emailThreads.ts).
export function stripReplyPrefix(subject: string | null | undefined): string {
  let s = (subject ?? '').trim()
  while (/^(re|fwd|fw|aw|wg)\s*:\s*/i.test(s)) {
    s = s.replace(/^(re|fwd|fw|aw|wg)\s*:\s*/i, '').trim()
  }
  return s
}
