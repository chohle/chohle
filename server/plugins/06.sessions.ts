// Signing out ends the session on the server, not only in the browser, and
// sessions nobody has used for a month are cleared away once a day.
import { endSessionByToken, pruneSessions } from '~~/server/utils/sessions'

export default defineNitroPlugin(() => {
  if (isDemo()) return
  sessionHooks.hook('clear', async (session) => {
    endSessionByToken(useDb(), (session.secure as { sid?: unknown } | undefined)?.sid)
  })
  if (process.env.NODE_ENV === 'test') return
  const timer = setInterval(() => pruneSessions(useDb()), 24 * 60 * 60 * 1000)
  ;(timer as { unref?: () => void }).unref?.()
  pruneSessions(useDb())
})
