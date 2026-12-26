// Two cheap checks in front of every handler:
//  1. Oversized bodies are refused before h3 buffers them (Caddy enforces the
//     same limit; this covers deployments without it). A declared length is
//     checked up front; a body sent without one (chunked) is counted as it
//     arrives and the connection is dropped once it passes the limit.
//  2. State-changing requests must come from this site. The session cookie is
//     SameSite=Lax, which stops other sites but not a page on a sibling
//     subdomain, and h3 happily parses a plain HTML form post as a body.
import type { IncomingMessage } from 'node:http'
import { withoutTrailingSlashes } from '~~/shared/utils/path'

const MAX_BODY_BYTES = 30 * 1024 * 1024
const MAX_PUBLIC_BODY_BYTES = 64 * 1024
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

function hostOf(url: string): string {
  try {
    return new URL(url).host.toLowerCase()
  } catch {
    return ''
  }
}

// Counts the bytes the HTTP parser hands to the request stream, whoever ends
// up reading it, and tears the request down past the limit.
function limitStreamedBody(req: IncomingMessage, limit: number) {
  let seen = 0
  const push = req.push.bind(req)
  // Whoever is reading the body gets the error; nobody reading must not crash.
  req.on('error', () => {})
  req.push = (chunk: unknown, encoding?: BufferEncoding) => {
    if (chunk && typeof (chunk as { length?: number }).length === 'number') {
      seen += (chunk as { length: number }).length
      if (seen > limit) {
        req.destroy(createError({ statusCode: 413, statusMessage: 'Request body too large' }))
        return false
      }
    }
    return push(chunk, encoding)
  }
}

export default defineEventHandler((event) => {
  if (SAFE_METHODS.has(event.method)) return

  // Signing in and accepting an invitation take a name, a password and a
  // code. They are open to anyone, so they get no room for more.
  const limit = /^\/api\/(auth|invite)\//.test(event.path || '')
    ? MAX_PUBLIC_BODY_BYTES
    : MAX_BODY_BYTES
  const length = Number(getHeader(event, 'content-length') || 0)
  if (length > limit) {
    throw createError({ statusCode: 413, statusMessage: 'Request body too large' })
  }
  if (getHeader(event, 'content-length') === undefined) limitStreamedBody(event.node.req, limit)

  // The MCP endpoint is authenticated by a bearer token, never by the session
  // cookie, so there is no ambient credential another site could ride on.
  if (withoutTrailingSlashes((event.path || '').split('?')[0]!) === '/mcp') return

  // Browsers state where a request came from; trust that when present.
  const fetchSite = getHeader(event, 'sec-fetch-site')
  if (fetchSite) {
    if (fetchSite === 'same-origin' || fetchSite === 'none') return
    throw createError({ statusCode: 403, statusMessage: 'Cross-site request refused' })
  }

  // Older browsers: compare Origin with the host we were addressed as. No
  // Origin at all means a non-browser client (curl, scripts), which carries no
  // ambient cookie risk.
  const origin = getHeader(event, 'origin')
  if (!origin) return
  const originHost = hostOf(origin)
  const allowed = new Set(
    [
      getHeader(event, 'x-forwarded-host'),
      getHeader(event, 'host'),
      hostOf(String(useRuntimeConfig().siteUrl || ''))
    ]
      .filter(Boolean)
      .map((h) => String(h).toLowerCase())
  )
  if (!originHost || !allowed.has(originHost)) {
    throw createError({ statusCode: 403, statusMessage: 'Cross-site request refused' })
  }
})
