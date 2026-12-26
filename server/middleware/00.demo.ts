// Demo mode wiring (runs only when CHOHLE_DEMO=true). For each request it:
//   1. blocks endpoints that reach external services (mailbox connect/sync) so
//      a public visitor can't make the demo talk to real bank/mail servers,
//   2. ensures a demo_sid cookie (the visitor's sandbox identity),
//   3. binds that session's database to event.context so useDb() resolves it,
//   4. auto-logins a guest so the app's requireUserSession() gates pass with no
//      login wall.
// The seed language for a brand-new sandbox follows the browser's
// Accept-Language; switching the UI later (or Reset) reseeds in that language.

import {
  DEMO_COOKIE,
  DemoUnavailableError,
  reserveDemoUpload,
  isDemo,
  isSessionId,
  newSessionId,
  normLocale,
  resolveSessionDb
} from '~~/server/utils/demo'
import { withoutTrailingSlashes } from '~~/shared/utils/path'

function initialLocale(event: Parameters<typeof getHeader>[0]): string {
  const header = getHeader(event, 'accept-language') || ''
  const tag = header.split(',')[0]?.trim().slice(0, 2).toLowerCase()
  return normLocale(tag)
}

// Endpoints that open a connection to a real external service (IMAP/SMTP
// servers, Gmail/Outlook OAuth + sync). Harmless local routes — listing or
// deleting mailbox rows — stay available inside the sandbox.
function reachesExternalService(path: string, method: string): boolean {
  return (
    // A bank "folder" connection reads and moves files in any directory of the
    // container; reading the current (empty) state stays available.
    (path.startsWith('/api/bank/connection') && method !== 'GET') ||
    path === '/api/auth/imap/connect' ||
    // No access tokens, and no MCP endpoint, on a public demo.
    path === '/mcp' ||
    // One shared account per sandbox: no users to manage or invite.
    path.startsWith('/api/team') ||
    path.startsWith('/api/auth/2fa') ||
    path.startsWith('/api/invite/') ||
    path.startsWith('/api/mcp/') ||
    path.startsWith('/api/auth/gmail/') ||
    path.startsWith('/api/auth/sso/') ||
    path.startsWith('/api/auth/outlook/') ||
    // The assistant drives an external LLM; never let a public demo visitor
    // reach it (and it could create records).
    path.startsWith('/api/assistant/') ||
    // Letters by post go to ePost and cost money.
    /^\/api\/letters\/[^/]+\/post(\/|$)/.test(path) ||
    // Any id spelling the handler accepts (1, 1.0, 0x1), not only digits.
    /^\/api\/mailboxes\/[^/]+\/sync$/.test(path)
  )
}

// A public sandbox needs far less room than a real instance. Without these
// limits an anonymous visitor could fill the shared disk.
const MAX_DEMO_JSON_BYTES = 512 * 1024
const MAX_DEMO_UPLOAD_BYTES = 6 * 1024 * 1024
const MAX_DEMO_UPLOADS_TOTAL = 40 * 1024 * 1024

function limitDemoBody(event: Parameters<typeof getHeader>[0], sid: string): void {
  if (event.method === 'GET' || event.method === 'HEAD' || event.method === 'OPTIONS') return
  const declared = getHeader(event, 'content-length')
  const hasBody = declared !== undefined || getHeader(event, 'transfer-encoding') !== undefined
  if (!hasBody) return
  // A body of undeclared length could not be refused before it is read.
  if (declared === undefined) {
    throw createError({ statusCode: 411, statusMessage: 'Content-Length required' })
  }
  const upload = (getHeader(event, 'content-type') || '').startsWith('multipart/form-data')
  if (Number(declared) > (upload ? MAX_DEMO_UPLOAD_BYTES : MAX_DEMO_JSON_BYTES)) {
    throw createError({ statusCode: 413, statusMessage: 'Too large for the demo' })
  }
  if (upload) {
    const release = reserveDemoUpload(sid, Number(declared), MAX_DEMO_UPLOADS_TOTAL)
    if (!release) {
      throw createError({
        statusCode: 413,
        statusMessage: 'Demo upload space is full, reset the demo'
      })
    }
    event.node.res.once('close', release)
  }
}

export default defineEventHandler(async (event) => {
  if (!isDemo()) return

  // The router ignores trailing slashes, so the block list must too.
  const path = withoutTrailingSlashes((event.path || '').split('?')[0]!)
  if (reachesExternalService(path, event.method)) {
    throw createError({ statusCode: 403, statusMessage: 'Disabled in the demo' })
  }

  let sid = getCookie(event, DEMO_COOKIE)
  if (!isSessionId(sid)) {
    sid = newSessionId()
    setCookie(event, DEMO_COOKIE, sid, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      secure: String(useRuntimeConfig().siteUrl || '').startsWith('https://'),
      maxAge: 60 * 60 * 24 * 7
    })
    // Rendering a page makes the server call its own API with the visitor's
    // request headers. Those calls must land in this sandbox, not each mint
    // another one, so the new id joins the headers they are copied from.
    // An id the visitor sent that was no good goes out first, or the calls
    // would each read that one and open a sandbox of their own.
    const sent = (event.node.req.headers.cookie || '')
      .split(';')
      .map((c) => c.trim())
      .filter((c) => c && !c.startsWith(`${DEMO_COOKIE}=`))
    event.node.req.headers.cookie = [...sent, `${DEMO_COOKIE}=${sid}`].join('; ')
  }

  // Handlers take the sandbox id from here, never from the cookie again.
  event.context.demoSid = sid
  try {
    event.context.demoDb = resolveSessionDb(sid, initialLocale(event), clientAddress(event))
  } catch (err) {
    if (err instanceof DemoUnavailableError) {
      throw createError({ statusCode: err.statusCode, statusMessage: err.message })
    }
    throw err
  }
  limitDemoBody(event, sid)

  // No login wall for a public demo: ensure a guest session exists so every
  // existing requireUserSession() call downstream just passes.
  const session = await getUserSession(event)
  if (!session?.user) {
    await setUserSession(event, {
      user: { id: 1, username: 'demo', name: 'Demo', role: 'admin', locale: 'en' }
    })
  }
})
