// Workspace policy: mandatory two-factor sign-in.
import { setTwoFactorRequired, twoFactorEnabled } from '~~/server/utils/twoFactor'

export default defineEventHandler(async (event) => {
  const me = await requireAdmin(event)
  const { require2fa } = await readObjectBody<{ require2fa?: unknown }>(event)
  if (typeof require2fa !== 'boolean') {
    throw createError({ statusCode: 400, statusMessage: 'require2fa (true or false)' })
  }
  const db = useDb()
  // Whoever makes it mandatory must already be able to pass it themselves.
  if (require2fa && !twoFactorEnabled(db, me.id)) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Set up two-factor sign-in for your own account first'
    })
  }
  setTwoFactorRequired(db, require2fa)
  return { ok: true }
})
