// End one session of the signed-in account.
import { currentSessionId } from '~~/server/utils/sessionUser'
import { endSession } from '~~/server/utils/sessions'

export default defineEventHandler(async (event) => {
  const me = await requireUser(event)
  const id = requireIdParam(event)
  // This browser signs out with the sign-out button, which also clears its cookie.
  if (id === currentSessionId(event)) {
    throw createError({ statusCode: 409, statusMessage: 'Use sign out for this device' })
  }
  if (!endSession(useDb(), me.id, id)) {
    throw createError({ statusCode: 404, statusMessage: 'Not found' })
  }
  return { ok: true }
})
