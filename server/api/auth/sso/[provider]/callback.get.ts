// Public on purpose: the provider sends the browser back here. Only a browser
// that started the attempt (the state in its session) gets any further.
import { tryRecordAudit } from '~~/server/utils/audit'
import { addressKey, clientAddress } from '~~/server/utils/clientAddress'
import { loginRetryAfter, recordLoginFailure } from '~~/server/utils/loginThrottle'
import { signIn } from '~~/server/utils/signIn'
import {
  completeSso,
  resolveSsoUser,
  SsoError,
  ssoProviders,
  type SsoPending
} from '~~/server/utils/sso'
import { twoFactorEnabled } from '~~/server/utils/twoFactor'

/** How long the two-factor code may take after the provider said yes. */
const CODE_MINUTES = 5

export default defineEventHandler(async (event) => {
  const provider = ssoProviders().find((p) => p.id === getRouterParam(event, 'provider'))
  if (!provider) throw createError({ statusCode: 404, statusMessage: 'Not found' })

  const query = getQuery(event)
  const pending = await takeOAuthPending<SsoPending>(
    event,
    'ssoPending',
    typeof query.state === 'string' ? query.state : ''
  )
  const code = typeof query.code === 'string' ? query.code : ''
  if (!pending || pending.provider !== provider.id || !code) {
    return sendRedirect(event, '/login?sso=failed')
  }

  // Refused attempts count like wrong passwords: each one is an entry in History.
  const client = addressKey(clientAddress(event) || 'unknown')
  if (loginRetryAfter(client) > 0) return sendRedirect(event, '/login?sso=failed')

  const db = useDb()
  let email = ''
  try {
    const identity = await completeSso(provider, pending, code)
    email = identity.email
    const user = resolveSsoUser(db, provider.id, identity)
    if (twoFactorEnabled(db, user.id)) {
      // The provider vouched for the person; the account still wants its own
      // second step. Nobody is signed in until the code is right.
      await setUserSession(event, {
        secure: {
          ssoCode: {
            userId: user.id,
            exp: Date.now() + CODE_MINUTES * 60 * 1000,
            ...(user.pendingTie
              ? { tie: { provider: provider.id, subject: identity.subject } }
              : {})
          }
        }
      })
      return sendRedirect(event, '/login?sso=code')
    }
    await signIn(event, user)
    return sendRedirect(event, '/')
  } catch (err) {
    const reason = err instanceof SsoError ? err.reason : 'failed'
    recordLoginFailure(client)
    console.warn(`[auth] sign-in with ${provider.id} refused: ${(err as Error).message}`)
    tryRecordAudit(db, {
      actor: 'not signed in',
      action: 'auth.sso-refused',
      target: `${provider.id}: ${email}`.slice(0, 120),
      status: 401,
      ip: clientAddress(event) || 'unknown'
    })
    return sendRedirect(event, `/login?sso=${reason}`)
  }
})
