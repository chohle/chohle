// Public: accept an invitation by choosing a password. Uses the link up and
// signs the user in.
import { signIn } from '~~/server/utils/signIn'
import { acceptInvite, maySignIn, MIN_PASSWORD_LENGTH, userForInvite } from '~~/server/utils/users'

export default defineEventHandler(async (event) => {
  const token = getRouterParam(event, 'token') ?? ''
  const { password } = await readObjectBody<{ password?: unknown }>(event)
  if (typeof password !== 'string' || [...password].length < MIN_PASSWORD_LENGTH) {
    throw createError({
      statusCode: 400,
      statusMessage: `The password needs at least ${MIN_PASSWORD_LENGTH} characters`
    })
  }
  const db = useDb()
  // Checked before hashing, so a dead link costs nothing.
  if (!userForInvite(db, token)) {
    throw createError({ statusCode: 404, statusMessage: 'This link is no longer valid' })
  }
  const hash = await hashPassword(password)
  const user = acceptInvite(db, token, hash)
  if (maySignIn(user)) await signIn(event, { ...user, password_hash: hash })
  return { ok: true }
})
