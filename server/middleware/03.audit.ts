// Records every request that changes something, once it has been answered:
// who, what, the outcome and the address it came from (server/utils/audit.ts).
// Runs after the session guard, so the account is the one the database
// confirmed, and before the permission check (03.audit sorts ahead of
// 03.permissions), so what that check refuses is recorded as well.
import { describeRequest, shouldRecord, tryRecordAudit } from '~~/server/utils/audit'
import { clientAddress } from '~~/server/utils/clientAddress'
import { requestUser } from '~~/server/utils/sessionUser'

export default defineEventHandler((event) => {
  // A demo visitor's sandbox is thrown away; there is nobody to read its history.
  if (isDemo()) return
  const what = describeRequest(event.method, event.path || '')
  if (!what) return
  const user = requestUser(event)
  // Signing out without being signed in is answered with a success, and is
  // not an event.
  if (!user && what.target === '/api/_auth/session') return
  const ip = clientAddress(event) || ''
  const res = event.node.res
  let done = false
  const record = () => {
    if (done) return
    done = true
    // A connection cut before the answer still ran the handler: the change
    // may well be saved, so it is recorded, as "no answer" (499).
    const status = res.writableFinished ? res.statusCode : 499
    if (!shouldRecord(status, !!user)) return
    tryRecordAudit(useDb(), {
      userId: user?.id,
      actor: user?.username ?? 'not signed in',
      ...what,
      status,
      ip
    })
  }
  res.once('finish', record)
  res.once('close', record)
})
