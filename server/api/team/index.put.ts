// Workspace switches: team mode (off locks every member out without deleting
// them) and mandatory two-factor sign-in.
import { setTwoFactorRequired, twoFactorEnabled } from '~~/server/utils/twoFactor'
import { setTeamEnabled } from '~~/server/utils/users'

export default defineEventHandler(async (event) => {
  const me = await requireAdmin(event)
  const { enabled, require2fa } = await readObjectBody<{ enabled?: unknown; require2fa?: unknown }>(
    event
  )
  if (
    (enabled !== undefined && typeof enabled !== 'boolean') ||
    (require2fa !== undefined && typeof require2fa !== 'boolean') ||
    (enabled === undefined && require2fa === undefined)
  ) {
    throw createError({ statusCode: 400, statusMessage: 'enabled or require2fa (true or false)' })
  }
  const db = useDb()
  // Whoever makes it mandatory must already be able to pass it themselves.
  if (require2fa && !twoFactorEnabled(db, me.id)) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Set up two-factor sign-in for your own account first'
    })
  }
  if (enabled !== undefined) setTeamEnabled(db, enabled)
  if (require2fa !== undefined) setTwoFactorRequired(db, require2fa)
  return { ok: true }
})
