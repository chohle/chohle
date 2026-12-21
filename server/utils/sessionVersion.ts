import { createHash } from 'node:crypto'

// Short fingerprint of the stored password hash, kept in the session. When the
// password changes the fingerprint no longer matches and every older session
// stops working (see server/middleware/01.session-guard.ts).
export function passwordVersion(passwordHash: string): string {
  return createHash('sha256').update(passwordHash).digest('hex').slice(0, 16)
}
