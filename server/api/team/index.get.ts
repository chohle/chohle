// The workspace's team: whether team mode is on, and its users.
import { twoFactorRequired } from '~~/server/utils/twoFactor'
import { listUsers, teamEnabled } from '~~/server/utils/users'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const db = useDb()
  return {
    enabled: teamEnabled(db),
    require2fa: twoFactorRequired(db),
    users: listUsers(db),
    mailReady: !!useRuntimeConfig().smtp.host
  }
})
