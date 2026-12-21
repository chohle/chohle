// The access tokens of the MCP endpoint (never the tokens themselves).
import { listApiTokens } from '~~/server/utils/apiTokens'

export default defineEventHandler(async (event) => {
  await requireUserSession(event)
  return { tokens: listApiTokens(useDb()) }
})
