// The one write path shared by the in-app assistant and the MCP endpoint:
// commit a batch of actions and record it in the audit trail, together or not
// at all.
import type { Database } from 'better-sqlite3'
import { commitActions, type CommitResult, type ProposedAction } from './commit'

/*
 * Don't duplicate customer contact details into the audit log; the action shape
 * (types, names, amounts) is enough to know what was done. Names/titles stay so
 * the trail is still meaningful.
 */
const SENSITIVE = new Set([
  'email',
  'phone',
  'street',
  'zip',
  'contactPerson',
  'contact_person',
  'notes',
  'vendor',
  'contentHtml',
  'content_html',
  'social',
  'website',
  'uid',
  'mwst',
  'hrNumber',
  'hr_number'
])

/** Deep-clone a value, replacing any sensitive field's value with "[redacted]". */
function redact(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(redact)
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      out[k] = SENSITIVE.has(k) ? '[redacted]' : redact(val)
    }
    return out
  }
  return v
}

/**
 * `actor` is who asked for the change (the owner's username, or the MCP token).
 * A prompt is free text and could carry personal data: only its presence is
 * recorded, never its content.
 */
export function commitWithAudit(
  db: Database,
  actions: ProposedAction[],
  actor: string | null,
  hadPrompt = false
): CommitResult {
  const auditPrompt = hadPrompt ? '[redacted]' : null
  const redacted = JSON.stringify(redact(actions))
  try {
    // One transaction: the changes and their audit row are saved together or
    // not at all (commitActions' own transaction nests as a savepoint).
    return db.transaction(() => {
      const result = commitActions(db, actions)
      db.prepare(
        `INSERT INTO assistant_audit (username, prompt, proposed_actions, result, status)
         VALUES (?, ?, ?, ?, 'committed')`
      ).run(actor, auditPrompt, redacted, JSON.stringify(result))
      return result
    })()
  } catch (err) {
    // Best-effort failure record (the data transaction already rolled back).
    try {
      db.prepare(
        `INSERT INTO assistant_audit (username, prompt, proposed_actions, status)
         VALUES (?, ?, ?, 'failed')`
      ).run(actor, auditPrompt, redacted)
    } catch {
      /* ignore audit write failure */
    }
    throw err
  }
}
