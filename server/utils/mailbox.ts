// Helpers shared by the mailbox API endpoints and the upcoming sync
// worker. Anything that touches encrypted columns goes through here so
// the secrets never leak into responses by accident.

import { encryptSecret } from './secrets'

export type Provider = 'outlook' | 'gmail' | 'imap'

// Shape returned by every per-provider sync driver. Hoisted here so
// outlook/gmail/imapSync.ts can import a single canonical interface
// instead of redeclaring it three times (which made Nuxt auto-import
// flag "Duplicated imports SyncResult" on boot).
export interface SyncResult {
  scanned: number
  inserted: number
  duplicates: number
  // Unmatched inbound parked in the triage queue (see server/utils/triage.ts).
  triaged: number
}

/** Mails one sync run takes. A run stays short; the next one goes on. */
export const MAX_MAILS_PER_SYNC = 200

/**
 * Where the next run starts. Normally now. A run that could not take
 * everything stops the clock at the newest mail it took (`newestMs`), so the
 * rest is not skipped; the five minutes undo the overlap each run subtracts.
 */
export function nextSyncStart(truncated: boolean, newestMs: number): string {
  return new Date(truncated && newestMs > 0 ? newestMs + 5 * 60_000 : Date.now()).toISOString()
}

export interface MailboxRow {
  id: number
  provider: Provider
  label: string
  email_address: string | null
  token_expires_at: string | null
  last_sync_at: string | null
  last_error: string | null
  created_at: string
}

// What we ever return to the client. Token columns and IMAP password
// stay server-side.
export interface MailboxResponse extends MailboxRow {
  provider_label: string
}

const PROVIDER_LABELS: Record<Provider, string> = {
  outlook: 'Microsoft 365 / Outlook',
  gmail: 'Google / Gmail',
  imap: 'IMAP'
}

export function toMailboxResponse(row: MailboxRow): MailboxResponse {
  return { ...row, provider_label: PROVIDER_LABELS[row.provider] }
}

/** The admin who connects a mailbox. */
export interface MailboxOwner {
  id: number
  username: string
}

function ownedBy(db: import('better-sqlite3').Database, id: number, owner?: MailboxOwner): number {
  if (owner) {
    try {
      db.prepare('UPDATE mailboxes SET created_by = ?, created_by_name = ? WHERE id = ?').run(
        owner.id,
        owner.username,
        id
      )
    } catch (err) {
      // Without its owner the mailbox would count as one from before owners
      // were recorded and never be paused. Better not connected at all.
      db.prepare('DELETE FROM mailboxes WHERE id = ?').run(id)
      throw err
    }
  }
  return id
}

// A mailbox is read for as long as the person who connected it is an active
// admin. Someone who has left, or is no longer admin, may still control that
// mailbox and what it delivers. Mailboxes from before the owner was recorded
// have none and go on as they were.
export const MAILBOX_IN_USE = `(created_by IS NULL OR EXISTS (
  SELECT 1 FROM users u WHERE u.id = mailboxes.created_by AND u.role = 'admin' AND u.status = 'active'))`

/** Says on each mailbox that is no longer read why, where the settings show it. */
export function markPausedMailboxes(db: import('better-sqlite3').Database): void {
  db.prepare(
    `UPDATE mailboxes
        SET last_error = 'Paused: connected by ' || created_by_name ||
                         ', who is no longer an admin here. Use "Sync now" to keep it, or remove it.'
      WHERE NOT ${MAILBOX_IN_USE}`
  ).run()
}

/** An admin who syncs a mailbox by hand answers for it from then on. */
export function takeOverMailbox(
  db: import('better-sqlite3').Database,
  id: number,
  owner: MailboxOwner
): void {
  db.prepare(
    `UPDATE mailboxes SET created_by = ?, created_by_name = ?, last_error = NULL
      WHERE id = ? AND NOT ${MAILBOX_IN_USE}`
  ).run(owner.id, owner.username, id)
}

export interface InsertOutlookMailboxInput {
  label: string
  emailAddress: string | null
  accessToken: string
  refreshToken: string
  expiresInSeconds: number
  clientId: string
  tenantId: string
}

// Wraps the encrypt + INSERT for the Outlook connect flow. Tokens are
// AES-256-GCM encrypted at rest; only `mailbox.id` is returned.
export function insertOutlookMailbox(
  db: import('better-sqlite3').Database,
  input: InsertOutlookMailboxInput,
  owner?: MailboxOwner
): number {
  const expiresAt = new Date(Date.now() + Math.max(0, input.expiresInSeconds) * 1000).toISOString()
  const info = db
    .prepare(
      `INSERT INTO mailboxes (provider, label, email_address, access_token_enc,
                             refresh_token_enc, token_expires_at,
                             provider_client_id, provider_tenant_id)
     VALUES ('outlook', ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      input.label.trim() || 'Outlook',
      input.emailAddress,
      encryptSecret(input.accessToken),
      encryptSecret(input.refreshToken),
      expiresAt,
      input.clientId,
      input.tenantId
    )
  return ownedBy(db, Number(info.lastInsertRowid), owner)
}

export interface InsertGmailMailboxInput {
  label: string
  emailAddress: string | null
  accessToken: string
  refreshToken: string
  expiresInSeconds: number
  clientId: string
  clientSecret: string
}

// Same idea as insertOutlookMailbox but for Gmail. Google's Web OAuth
// client requires a client_secret on the token exchange even with PKCE,
// so we encrypt and store it alongside the tokens for the refresh flow.
export function insertGmailMailbox(
  db: import('better-sqlite3').Database,
  input: InsertGmailMailboxInput,
  owner?: MailboxOwner
): number {
  const expiresAt = new Date(Date.now() + Math.max(0, input.expiresInSeconds) * 1000).toISOString()
  const info = db
    .prepare(
      `INSERT INTO mailboxes (provider, label, email_address, access_token_enc,
                             refresh_token_enc, token_expires_at,
                             provider_client_id, provider_client_secret_enc)
     VALUES ('gmail', ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      input.label.trim() || 'Gmail',
      input.emailAddress,
      encryptSecret(input.accessToken),
      encryptSecret(input.refreshToken),
      expiresAt,
      input.clientId,
      encryptSecret(input.clientSecret)
    )
  return ownedBy(db, Number(info.lastInsertRowid), owner)
}

export interface InsertImapMailboxInput {
  label: string
  emailAddress: string | null
  host: string
  port: number
  user: string
  password: string
}

// IMAP has no OAuth; the user supplies host/port/user/password directly.
// We encrypt the password at rest (AES-256-GCM) like the OAuth tokens.
// The connect endpoint must have already verified the credentials by
// logging in once before calling this.
export function insertImapMailbox(
  db: import('better-sqlite3').Database,
  input: InsertImapMailboxInput,
  owner?: MailboxOwner
): number {
  const info = db
    .prepare(
      `INSERT INTO mailboxes (provider, label, email_address,
                             imap_host, imap_port, imap_user, imap_password_enc)
     VALUES ('imap', ?, ?, ?, ?, ?, ?)`
    )
    .run(
      input.label.trim() || input.emailAddress || input.user,
      input.emailAddress,
      input.host.trim(),
      input.port,
      input.user.trim(),
      encryptSecret(input.password)
    )
  return ownedBy(db, Number(info.lastInsertRowid), owner)
}
