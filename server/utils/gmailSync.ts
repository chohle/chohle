// Gmail (Google Gmail API v1) sync driver.
//
// Mirror of outlookSync.ts. The sync worker calls `syncGmailMailbox` per
// connected gmail mailbox on a schedule (and the manual "Sync now"
// endpoint calls it directly). It refreshes the access token if needed,
// lists inbox message IDs since the last sync, fetches each message's
// headers + body, and inserts the ones whose In-Reply-To / References
// match a Message-ID chohle previously captured on outbound. No
// whole-inbox import; only replies to mail we actually sent.

import type { Database } from 'better-sqlite3'
import { decryptSecret, encryptSecret } from './secrets'
import { externalFetch } from './externalFetch'
import { capMailBody } from './mailBody'
import { MAILBOX_IN_USE, MAX_MAILS_PER_SYNC, nextSyncStart, type SyncResult } from './mailbox'
import { knownCorrespondent, loadHandledInboundIds, triageInbound } from './triage'

// Distinct from the safe `MailboxRow` in server/utils/mailbox.ts on
// purpose; this one carries the encrypted token columns + Google client
// app credentials needed for token refresh.
interface GmailSyncMailbox {
  id: number
  provider: 'outlook' | 'gmail' | 'imap'
  email_address: string | null
  access_token_enc: string | null
  refresh_token_enc: string | null
  token_expires_at: string | null
  provider_client_id: string | null
  provider_client_secret_enc: string | null
  last_sync_at: string | null
}

interface TokenResponse {
  access_token: string
  refresh_token?: string
  expires_in: number
}

interface GmailListResponse {
  messages?: Array<{ id: string; threadId: string }>
  nextPageToken?: string
}

interface GmailHeader {
  name: string
  value: string
}
interface GmailPart {
  mimeType?: string
  headers?: GmailHeader[]
  body?: { data?: string; size?: number }
  parts?: GmailPart[]
}
interface GmailMessage {
  id: string
  threadId?: string
  internalDate?: string
  payload?: GmailPart
}

// [^<>] and not [^>]: a header that is one long run of "<" would otherwise take
// quadratic time to search.
const MESSAGE_ID_RE = /<[^<>]+>/g

function stripAngles(id: string): string {
  return id.replace(/^<|>$/g, '').trim()
}

function header(headers: GmailHeader[] | undefined, name: string): string | null {
  const lower = name.toLowerCase()
  for (const h of headers ?? []) {
    if (h.name?.toLowerCase() === lower) return h.value
  }
  return null
}

// In-Reply-To is usually one id; References can be space-separated.
function extractAnchors(payload: GmailPart | undefined): string[] {
  const ids: string[] = []
  const inReply = header(payload?.headers, 'In-Reply-To')
  const refs = header(payload?.headers, 'References')
  if (inReply) ids.push(...(inReply.match(MESSAGE_ID_RE) ?? [inReply]))
  if (refs) ids.push(...(refs.match(MESSAGE_ID_RE) ?? refs.split(/\s+/)))
  return Array.from(new Set(ids.map(stripAngles).filter(Boolean)))
}

// Gmail's payload is a tree of parts. Walk it depth first and return the
// first part matching the wanted mimeType. base64url decode the body.
function findPart(payload: GmailPart | undefined, wantMime: string): string {
  if (!payload) return ''
  if (payload.mimeType === wantMime && payload.body?.data) {
    return Buffer.from(payload.body.data, 'base64url').toString('utf8')
  }
  for (const child of payload.parts ?? []) {
    const r = findPart(child, wantMime)
    if (r) return r
  }
  return ''
}

async function refreshAccessToken(db: Database, mailbox: GmailSyncMailbox): Promise<string> {
  if (
    !mailbox.refresh_token_enc ||
    !mailbox.provider_client_id ||
    !mailbox.provider_client_secret_enc
  ) {
    throw new Error('mailbox missing refresh token or app credentials; reconnect required')
  }
  const refresh = decryptSecret(mailbox.refresh_token_enc)
  const clientSecret = decryptSecret(mailbox.provider_client_secret_enc)
  const body = new URLSearchParams({
    client_id: mailbox.provider_client_id,
    client_secret: clientSecret,
    grant_type: 'refresh_token',
    refresh_token: refresh
  })
  const res = await $fetch<TokenResponse>('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString()
  })
  // Google usually does NOT issue a new refresh_token on refresh; keep the old one.
  const expiresAt = new Date(Date.now() + res.expires_in * 1000).toISOString()
  db.prepare(
    `UPDATE mailboxes SET access_token_enc = ?, refresh_token_enc = ?, token_expires_at = ?
     WHERE id = ?`
  ).run(
    encryptSecret(res.access_token),
    encryptSecret(res.refresh_token ?? refresh),
    expiresAt,
    mailbox.id
  )
  return res.access_token
}

async function ensureFreshToken(db: Database, mailbox: GmailSyncMailbox): Promise<string> {
  if (!mailbox.access_token_enc) throw new Error('mailbox has no access token; reconnect required')
  const expiresAt = mailbox.token_expires_at ? new Date(mailbox.token_expires_at).getTime() : 0
  // Refresh 60s before expiry so a long sync run doesn't time out mid-way.
  if (expiresAt - 60_000 > Date.now()) return decryptSecret(mailbox.access_token_enc)
  return refreshAccessToken(db, mailbox)
}

// Gmail's `q` supports `after:<unix-seconds>`. Returns message IDs
// (Gmail's list endpoint doesn't return headers/body, that needs a
// follow-up get per message). The list comes newest first and cannot be
// turned around, so all ids of the window are listed (cheap) and the caller
// takes the oldest of them.
const MAX_LISTED_IDS = 5000

async function listInboxIdsSince(token: string, sinceUnix: number): Promise<string[]> {
  const q = encodeURIComponent(`in:inbox after:${sinceUnix}`)
  let url: string | undefined =
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${q}&maxResults=500`
  const ids: string[] = []
  while (url && ids.length < MAX_LISTED_IDS) {
    // externalFetch: $fetch on this dynamic URL trips TS2321 (see externalFetch.ts).
    const res: GmailListResponse = await externalFetch<GmailListResponse>(url, {
      headers: { Authorization: `Bearer ${token}` }
    })
    for (const m of res.messages ?? []) ids.push(m.id)
    if (!res.nextPageToken) break
    url = `https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${q}&maxResults=500&pageToken=${encodeURIComponent(res.nextPageToken)}`
  }
  return ids
}

async function getMessage(token: string, id: string): Promise<GmailMessage> {
  // format=full gives us headers + body parts in one call.
  return $fetch<GmailMessage>(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=full`,
    { headers: { Authorization: `Bearer ${token}` } }
  )
}

export async function syncGmailMailbox(
  db: Database,
  mailbox: GmailSyncMailbox
): Promise<SyncResult> {
  const token = await ensureFreshToken(db, mailbox)
  // First sync: look back 7 days. Otherwise resume from last_sync_at
  // minus 5 minutes overlap so a slow-clock reply doesn't slip through.
  const sinceMs = mailbox.last_sync_at
    ? new Date(mailbox.last_sync_at).getTime() - 5 * 60_000
    : Date.now() - 7 * 24 * 60 * 60 * 1000
  const sinceUnix = Math.floor(sinceMs / 1000)

  // Oldest first, and no more than one run takes: the rest stays for the next
  // run, which starts at the newest mail this one took.
  const listed = await listInboxIdsSince(token, sinceUnix)
  const ids = listed.slice(-MAX_MAILS_PER_SYNC).reverse()
  const truncated = listed.length > ids.length
  let newestMs = 0

  // Pre-load every Message-ID chohle has on file — outbound AND already-matched
  // inbound — so a reply can thread off any earlier message in the chain, not
  // only the one we originally sent. Long threads sometimes reference just a
  // prior inbound message in In-Reply-To with a truncated References header.
  const projectByMsgId = new Map<string, number>()
  const anchorRows = db
    .prepare(`SELECT project_id, message_id FROM project_emails WHERE message_id IS NOT NULL`)
    .all() as Array<{ project_id: number; message_id: string }>
  for (const r of anchorRows) projectByMsgId.set(r.message_id, r.project_id)

  // Already-handled inbound ids: attached to a project OR sitting in triage.
  const existingInbound = loadHandledInboundIds(db)

  // OR IGNORE: a DB-level backstop on the unique message_id index in case two
  // runs overlap and both clear the in-memory dedup check.
  const insert = db.prepare(
    `INSERT OR IGNORE INTO project_emails (project_id, direction, from_address, to_address,
                                 subject, body_html, body_text, sent_at, message_id)
     VALUES (?, 'inbound', ?, ?, ?, ?, ?, ?, ?)`
  )

  let inserted = 0
  let duplicates = 0
  let triaged = 0
  for (const id of ids) {
    const msg = await getMessage(token, id)
    newestMs = Math.max(newestMs, Number(msg.internalDate) || 0)
    const incomingMsgId =
      header(msg.payload?.headers, 'Message-Id') ?? header(msg.payload?.headers, 'Message-ID')
    const normalisedIncoming = incomingMsgId ? stripAngles(incomingMsgId) : null
    if (normalisedIncoming && existingInbound.has(normalisedIncoming)) {
      duplicates += 1
      continue
    }

    const anchors = extractAnchors(msg.payload)
    let projectId: number | undefined
    for (const a of anchors) {
      const match = projectByMsgId.get(a)
      if (match !== undefined) {
        projectId = match
        break
      }
    }

    const { html, text } = capMailBody(
      findPart(msg.payload, 'text/html'),
      findPart(msg.payload, 'text/plain')
    )
    const from = header(msg.payload?.headers, 'From')
    const to = header(msg.payload?.headers, 'To')
    const subject = header(msg.payload?.headers, 'Subject') ?? ''
    const dateMs = msg.internalDate ? Number(msg.internalDate) : Date.now()
    const sentAt = new Date(dateMs).toISOString().replace('T', ' ').slice(0, 19)

    // A reference to a known mail is something any sender can write. Only a
    // sender the project already writes with is filed without a person looking.
    const thread = projectId
    if (projectId && !knownCorrespondent(db, projectId, from)) projectId = undefined

    // No header thread match → park it in triage with a suggestion instead of
    // dropping it.
    if (!projectId) {
      if (
        triageInbound(db, {
          suggestProjectId: thread ?? null,
          mailboxId: mailbox.id,
          messageId: normalisedIncoming,
          inReplyTo: anchors[0] ?? null,
          referencesIds: anchors.length ? anchors.join(' ') : null,
          fromAddress: from,
          toAddress: to,
          subject,
          bodyHtml: html,
          bodyText: text,
          sentAt
        }) === 'triaged'
      ) {
        triaged += 1
        if (normalisedIncoming) existingInbound.add(normalisedIncoming)
      }
      continue
    }

    const info = insert.run(projectId, from, to, subject, html, text, sentAt, normalisedIncoming)
    if (info.changes > 0) {
      inserted += 1
      if (normalisedIncoming) {
        existingInbound.add(normalisedIncoming)
        // Register as an anchor so a later message in this same batch can
        // thread off it.
        projectByMsgId.set(normalisedIncoming, projectId)
      }
    } else {
      duplicates += 1
    }
  }

  db.prepare(`UPDATE mailboxes SET last_sync_at = ?, last_error = NULL WHERE id = ?`).run(
    nextSyncStart(truncated, newestMs),
    mailbox.id
  )

  return { scanned: ids.length, inserted, duplicates, triaged }
}

export function listGmailMailboxes(db: Database): GmailSyncMailbox[] {
  return db
    .prepare(
      `SELECT id, provider, email_address, access_token_enc, refresh_token_enc,
            token_expires_at, provider_client_id, provider_client_secret_enc, last_sync_at
     FROM mailboxes WHERE provider = 'gmail' AND ${MAILBOX_IN_USE}`
    )
    .all() as GmailSyncMailbox[]
}
