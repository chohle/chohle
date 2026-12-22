// The MCP endpoint (see server/utils/mcp.ts). It is authenticated by an access
// token from Settings, sent as `Authorization: Bearer <token>`; the login
// session plays no part here. Without any token created, nothing gets in.
import { verifyApiToken } from '~~/server/utils/apiTokens'
import { handleMcpMessage } from '~~/server/utils/mcp'

const MAX_BATCH = 20

export default defineEventHandler(async (event) => {
  if (isDemo()) throw createError({ statusCode: 403, statusMessage: 'Disabled in the demo' })

  // No server-initiated stream is offered, so there is nothing to GET.
  if (event.method !== 'POST') {
    setHeader(event, 'Allow', 'POST')
    throw createError({ statusCode: 405, statusMessage: 'Method Not Allowed' })
  }

  const db = useDb()
  const presented = getHeader(event, 'authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1]
  const token = verifyApiToken(db, presented)
  if (!token) {
    setHeader(event, 'WWW-Authenticate', 'Bearer')
    throw createError({ statusCode: 401, statusMessage: 'A valid access token is required' })
  }

  const ip = clientAddress(event) || ''
  let body: unknown
  try {
    body = await readBody(event)
  } catch {
    return { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }
  }

  if (Array.isArray(body)) {
    if (body.length === 0 || body.length > MAX_BATCH) {
      return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } }
    }
    const answers = body.map((m) => handleMcpMessage(db, token, m, ip)).filter(Boolean)
    if (answers.length) return answers
  } else {
    const answer = handleMcpMessage(db, token, body, ip)
    if (answer) return answer
  }
  // Only notifications: accepted, nothing to say.
  setResponseStatus(event, 202)
  return null
})
