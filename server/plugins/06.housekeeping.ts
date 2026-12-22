// Signing out ends the session on the server, not only in the browser. Once a
// day, sessions nobody has used for a month and history older than two years
// are cleared away.
import { pruneAudit, recordPendingRestore } from '~~/server/utils/audit'
import { endSessionByToken, pruneSessions } from '~~/server/utils/sessions'

export default defineNitroPlugin(() => {
  if (isDemo()) return
  sessionHooks.hook('clear', async (session) => {
    endSessionByToken(useDb(), (session.secure as { sid?: unknown } | undefined)?.sid)
  })
  recordPendingRestore(useDb())
  if (process.env.NODE_ENV === 'test') return
  const tidy = () => {
    pruneSessions(useDb())
    pruneAudit(useDb())
  }
  const timer = setInterval(tidy, 24 * 60 * 60 * 1000)
  ;(timer as { unref?: () => void }).unref?.()
  tidy()
})
