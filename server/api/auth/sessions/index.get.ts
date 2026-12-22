// Where the signed-in account is signed in.
import { currentSessionId } from '~~/server/utils/sessionUser'
import { listSessions } from '~~/server/utils/sessions'

export default defineEventHandler(async (event) => {
  const me = await requireUser(event)
  const current = currentSessionId(event)
  return listSessions(useDb(), me.id).map((s) => ({
    id: s.id,
    device: s.device,
    ip: s.ip,
    createdAt: s.created_at,
    lastSeenAt: s.last_seen_at,
    current: s.id === current
  }))
})
