// Sign out everywhere else: end every session of the account but this one.
import { currentSessionId } from '~~/server/utils/sessionUser'
import { endOtherSessions } from '~~/server/utils/sessions'

export default defineEventHandler(async (event) => {
  const me = await requireUser(event)
  // An open password link is another way in, so it goes with the sessions.
  useDb().prepare('DELETE FROM user_invites WHERE user_id = ?').run(me.id)
  return { ended: endOtherSessions(useDb(), me.id, currentSessionId(event)) }
})
