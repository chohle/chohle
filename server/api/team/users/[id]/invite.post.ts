// Send a fresh link: a new invitation, or a way back in after a lost password.
import { inviteLink, sendInviteMail } from '~~/server/utils/inviteMail'
import { reinviteUser } from '~~/server/utils/users'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const { user, token } = reinviteUser(useDb(), requireIdParam(event))
  // The link also goes back to the admin: without a working mail server it is
  // the only way to pass the invitation on.
  let mailed = true
  try {
    await sendInviteMail(user, token)
  } catch {
    mailed = false
  }
  return { user, link: inviteLink(token), mailed }
})
