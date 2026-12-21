// Change a user's name or role, or disable and re-enable the account.
import { updateUser } from '~~/server/utils/users'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const body = await readObjectBody<{ role?: unknown; disabled?: unknown; name?: unknown }>(event)
  return updateUser(useDb(), requireIdParam(event), body)
})
