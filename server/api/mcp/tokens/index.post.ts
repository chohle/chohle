// Create an MCP access token. The response is the only place the token itself
// ever appears.
import { createApiToken } from '~~/server/utils/apiTokens'

export default defineEventHandler(async (event) => {
  await requireUserSession(event)
  const body = await readObjectBody<{ name?: unknown; scope?: unknown }>(event)
  return createApiToken(useDb(), { name: body.name, scope: body.scope })
})
