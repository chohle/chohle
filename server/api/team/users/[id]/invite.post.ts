// Send a fresh link: a new invitation, or a way back in after a lost password.
import { deliverInvite } from '~~/server/utils/inviteMail'
import { reinviteUser } from '~~/server/utils/users'

export default defineEventHandler(async (event) => {
  const me = await requireAdmin(event)
  const { user, token } = reinviteUser(useDb(), requireIdParam(event), me.id)
  const { shown, ...result } = await deliverInvite(user, token, getRequestURL(event).origin)
  if (shown && user.status === 'active') {
    // The admin now holds a link that sets this person's password.
    tryRecordAudit(useDb(), {
      userId: me.id,
      actor: me.username,
      action: 'team.password-link-shown',
      target: user.username
    })
  }
  return result
})
