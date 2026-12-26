// Signing out ends the session on the server, not only in the browser. Once a
// day, sessions nobody has used for a month and history older than two years
// are cleared away, with old unassigned mail and mail images nothing uses.
import { pruneAudit, recordPendingRestore } from '~~/server/utils/audit'
import { endSessionByToken, pruneSessions } from '~~/server/utils/sessions'
import { pruneEmailImages, pruneTriage } from '~~/server/utils/tidy'
import { emailAssetsDir } from '~~/server/utils/uploads'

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
    try {
      pruneTriage(useDb())
      pruneEmailImages(useDb(), emailAssetsDir())
    } catch (err) {
      console.error(`[housekeeping] ${(err as Error).message}`)
    }
  }
  const timer = setInterval(tidy, 24 * 60 * 60 * 1000)
  ;(timer as { unref?: () => void }).unref?.()
  tidy()
})
