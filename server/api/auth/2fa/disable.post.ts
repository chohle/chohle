// Switch two-factor sign-in off. Asks for the password again, so an unattended
// browser is not enough to weaken the account.
import { requirePasswordAgain } from '~~/server/utils/passwordAgain'
import { disableTwoFactor, twoFactorRequired } from '~~/server/utils/twoFactor'

export default defineEventHandler(async (event) => {
  const me = await requireUser(event)
  const { password } = await readObjectBody<{ password?: unknown }>(event)
  const db = useDb()
  if (twoFactorRequired(db)) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Two-factor sign-in is required in this workspace'
    })
  }
  await requirePasswordAgain(event, db, me, password, 'Password is incorrect')
  // The password check took a moment; the policy may have changed meanwhile.
  if (twoFactorRequired(db)) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Two-factor sign-in is required in this workspace'
    })
  }
  disableTwoFactor(db, me.id)
  return { ok: true }
})
