// Confirm the setup with a code from the app. Answers with the recovery codes,
// which are never shown again.
import { confirmTwoFactor } from '~~/server/utils/twoFactor'

export default defineEventHandler(async (event) => {
  await requireUserSession(event)
  const me = requestUser(event)
  if (!me) throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  const { code } = await readObjectBody<{ code?: unknown }>(event)
  if (typeof code !== 'string') {
    throw createError({ statusCode: 400, statusMessage: 'A code is required' })
  }
  return { recoveryCodes: confirmTwoFactor(useDb(), me.id, code) }
})
