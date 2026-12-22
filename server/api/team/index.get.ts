// The workspace's users and its sign-in policy.
import { twoFactorRequired } from '~~/server/utils/twoFactor'
import { listUsers } from '~~/server/utils/users'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const db = useDb()
  return {
    require2fa: twoFactorRequired(db),
    users: listUsers(db),
    mailReady: !!useRuntimeConfig().smtp.host
  }
})
