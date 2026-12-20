import { passwordVersion } from '~~/server/utils/sessionVersion'

export default defineEventHandler(async (event) => {
  await requireUserSession(event)

  const body = (await readBody(event).catch(() => null)) as Record<string, unknown> | null
  const currentPassword = body?.currentPassword
  const newPassword = body?.newPassword
  if (
    typeof currentPassword !== 'string' ||
    typeof newPassword !== 'string' ||
    !currentPassword ||
    newPassword.length < 8
  ) {
    throw createError({
      statusCode: 400,
      statusMessage: 'New password must be at least 8 characters'
    })
  }

  const db = useDb()
  const owner = db.prepare('SELECT password_hash FROM owner WHERE id = 1').get() as
    { password_hash: string } | undefined
  if (!owner || !(await verifyPassword(owner.password_hash, currentPassword))) {
    throw createError({ statusCode: 401, statusMessage: 'Current password is incorrect' })
  }

  const hash = await hashPassword(newPassword)
  db.prepare('UPDATE owner SET password_hash = ? WHERE id = 1').run(hash)
  // Keep this browser signed in; every other session carries the old
  // fingerprint and is rejected from now on.
  await setUserSession(event, { pwv: passwordVersion(hash) })
  return { ok: true }
})
