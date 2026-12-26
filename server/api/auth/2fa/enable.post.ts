// Confirm the setup with a code from the app. Answers with the recovery codes,
// which are never shown again.
import { currentSessionId } from '~~/server/utils/sessionUser'
import { endOtherSessions, rotateSession } from '~~/server/utils/sessions'
import { confirmTwoFactor } from '~~/server/utils/twoFactor'

export default defineEventHandler(async (event) => {
  const me = await requireUser(event)
  const { code } = await readObjectBody<{ code?: unknown }>(event)
  if (typeof code !== 'string') {
    throw createError({ statusCode: 400, statusMessage: 'A code is required' })
  }
  const db = useDb()
  const recoveryCodes = confirmTwoFactor(db, me.id, code)
  // Sessions opened with the password alone end here; this browser stays.
  const keep = currentSessionId(event)
  if (keep) await setUserSession(event, { secure: { sid: rotateSession(db, keep) } })
  endOtherSessions(db, me.id, keep)
  return { recoveryCodes }
})
