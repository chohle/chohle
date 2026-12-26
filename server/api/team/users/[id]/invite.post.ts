// Send a fresh link: a new invitation, or a way back in after a lost password.
import { deliverInvite } from '~~/server/utils/inviteMail'
import { reinviteUser } from '~~/server/utils/users'

export default defineEventHandler(async (event) => {
  const me = await requireAdmin(event)
  const { user, token } = reinviteUser(useDb(), requireIdParam(event), me.id)
  return deliverInvite(user, token, getRequestURL(event).origin)
})
