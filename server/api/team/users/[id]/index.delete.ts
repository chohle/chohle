// Remove a user for good. Their past work stays; the account is gone.
import { removeUser } from '~~/server/utils/users'

export default defineEventHandler(async (event) => {
  const me = await requireAdmin(event)
  const id = requireIdParam(event)
  if (id === me.id) {
    throw createError({ statusCode: 409, statusMessage: 'You cannot remove your own account' })
  }
  removeUser(useDb(), id)
  return { ok: true }
})
