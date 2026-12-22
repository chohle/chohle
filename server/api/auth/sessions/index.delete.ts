// Sign out everywhere else: end every session of the account but this one.
import { currentSessionId } from '~~/server/utils/sessionUser'
import { endOtherSessions } from '~~/server/utils/sessions'

export default defineEventHandler(async (event) => {
  const me = await requireUser(event)
  return { ended: endOtherSessions(useDb(), me.id, currentSessionId(event)) }
})
