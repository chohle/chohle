// Switch two-factor sign-in off. Asks for the password again, so an unattended
// browser is not enough to weaken the account.
import { disableTwoFactor, twoFactorRequired } from '~~/server/utils/twoFactor'

export default defineEventHandler(async (event) => {
  await requireUserSession(event)
  const me = requestUser(event)
  if (!me) throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  const { password } = await readObjectBody<{ password?: unknown }>(event)
  const db = useDb()
  if (twoFactorRequired(db)) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Two-factor sign-in is required in this workspace'
    })
  }
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(me.id) as
    { password_hash: string } | undefined
  if (
    typeof password !== 'string' ||
    !row ||
    !(await verifyPassword(row.password_hash, password))
  ) {
    throw createError({ statusCode: 401, statusMessage: 'Password is incorrect' })
  }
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
