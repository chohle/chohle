// Switch team mode on or off. Off locks every member out without deleting them.
import { setTeamEnabled } from '~~/server/utils/users'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const { enabled } = await readObjectBody<{ enabled?: unknown }>(event)
  if (typeof enabled !== 'boolean') {
    throw createError({ statusCode: 400, statusMessage: 'enabled must be true or false' })
  }
  setTeamEnabled(useDb(), enabled)
  return { ok: true }
})
