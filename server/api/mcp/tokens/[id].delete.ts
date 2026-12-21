// Revoke an MCP access token: clients using it are locked out at once.
import { revokeApiToken } from '~~/server/utils/apiTokens'

export default defineEventHandler(async (event) => {
  await requireUserSession(event)
  const id = requireIdParam(event)
  if (!revokeApiToken(useDb(), id)) {
    throw createError({ statusCode: 404, statusMessage: 'Not found' })
  }
  return { ok: true }
})
