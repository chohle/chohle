// Invite a user: they get a link by email and choose their own password.
import { inviteLink, sendInviteMail } from '~~/server/utils/inviteMail'
import { inviteUser } from '~~/server/utils/users'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const body = await readObjectBody<{ name?: unknown; email?: unknown; role?: unknown }>(event)
  const { user, token } = inviteUser(useDb(), body)
  const origin = getRequestURL(event).origin
  // The link also goes back to the admin: without a working mail server it is
  // the only way to pass the invitation on.
  let mailed = true
  try {
    await sendInviteMail(user, token, origin)
  } catch {
    mailed = false
  }
  return { user, link: inviteLink(token, origin), mailed }
})
