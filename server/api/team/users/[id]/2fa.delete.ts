// An admin switches another user's two-factor sign-in off, for a lost phone.
// The user sets it up again at the next sign-in when the workspace requires it.
import { disableTwoFactor } from '~~/server/utils/twoFactor'

export default defineEventHandler(async (event) => {
  const me = await requireAdmin(event)
  const id = requireIdParam(event)
  // One's own is switched off in the profile, where the password is asked
  // again. Without that, a session left open would be enough to remove it.
  if (id === me.id) {
    throw createError({ statusCode: 409, statusMessage: 'Switch your own off in your profile' })
  }
  disableTwoFactor(useDb(), id)
  return { ok: true }
})
