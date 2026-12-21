// An admin switches a user's two-factor sign-in off, for a lost phone. The
// user sets it up again at the next sign-in when the workspace requires it.
import { disableTwoFactor } from '~~/server/utils/twoFactor'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  disableTwoFactor(useDb(), requireIdParam(event))
  return { ok: true }
})
