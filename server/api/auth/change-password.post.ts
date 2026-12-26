import { currentSessionId } from '~~/server/utils/sessionUser'
import { passwordVersion } from '~~/server/utils/sessionVersion'
import { endOtherSessions, rotateSession } from '~~/server/utils/sessions'
import { MIN_PASSWORD_LENGTH } from '~~/server/utils/users'

export default defineEventHandler(async (event) => {
  const me = await requireUser(event)

  const body = (await readBody(event).catch(() => null)) as Record<string, unknown> | null
  const currentPassword = body?.currentPassword
  const newPassword = body?.newPassword
  if (
    typeof currentPassword !== 'string' ||
    typeof newPassword !== 'string' ||
    !currentPassword ||
    [...newPassword].length < MIN_PASSWORD_LENGTH
  ) {
    throw createError({
      statusCode: 400,
      statusMessage: `New password must be at least ${MIN_PASSWORD_LENGTH} characters`
    })
  }

  const db = useDb()
  const owner = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(me.id) as
    { password_hash: string } | undefined
  if (!owner || !(await verifyPassword(owner.password_hash, currentPassword))) {
    throw createError({ statusCode: 401, statusMessage: 'Current password is incorrect' })
  }

  const hash = await hashPassword(newPassword)
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, me.id)
  // A password link that is still open would set the password again.
  db.prepare('DELETE FROM user_invites WHERE user_id = ?').run(me.id)
  // Keep this browser signed in; every other session carries the old
  // fingerprint and is rejected from now on, so their rows go too.
  const keep = currentSessionId(event)
  await setUserSession(event, {
    pwv: passwordVersion(hash),
    ...(keep ? { secure: { sid: rotateSession(db, keep) } } : {})
  })
  endOtherSessions(db, me.id, keep)
  return { ok: true }
})
