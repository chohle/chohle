// Invite a user: they get a link by email and choose their own password.
import { deliverInvite } from '~~/server/utils/inviteMail'
import { inviteUser } from '~~/server/utils/users'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const body = await readObjectBody<{ name?: unknown; email?: unknown; role?: unknown }>(event)
  const { user, token } = inviteUser(useDb(), body)
  return deliverInvite(user, token, getRequestURL(event).origin)
})
