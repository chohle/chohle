// Invite a user: they get a link by email and choose their own password.
import { deliverInvite } from '~~/server/utils/inviteMail'
import { inviteUser } from '~~/server/utils/users'

export default defineEventHandler(async (event) => {
  const me = await requireAdmin(event)
  const body = await readObjectBody<{ name?: unknown; email?: unknown; role?: unknown }>(event)
  const { user, token } = inviteUser(useDb(), body, me.id)
  return deliverInvite(user, token, getRequestURL(event).origin)
})
