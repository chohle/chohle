// Two cheap checks in front of every handler:
//  1. Oversized bodies are refused before h3 buffers them (Caddy enforces the
//     same limit; this covers deployments without it).
//  2. State-changing requests must come from this site. The session cookie is
//     SameSite=Lax, which stops other sites but not a page on a sibling
//     subdomain, and h3 happily parses a plain HTML form post as a body.
const MAX_BODY_BYTES = 30 * 1024 * 1024
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

function hostOf(url: string): string {
  try {
    return new URL(url).host.toLowerCase()
  } catch {
    return ''
  }
}

export default defineEventHandler((event) => {
  if (SAFE_METHODS.has(event.method)) return

  const length = Number(getHeader(event, 'content-length') || 0)
  if (length > MAX_BODY_BYTES) {
    throw createError({ statusCode: 413, statusMessage: 'Request body too large' })
  }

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
