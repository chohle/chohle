// Public on purpose: the first step of signing in with Google or Microsoft.
// Remembers what the provider must bring back and sends the browser there.
import { beginSso, ssoProviders } from '~~/server/utils/sso'

export default defineEventHandler(async (event) => {
  const provider = ssoProviders().find((p) => p.id === getRouterParam(event, 'provider'))
  if (!provider) throw createError({ statusCode: 404, statusMessage: 'Not found' })
  if ((await getUserSession(event)).user) return sendRedirect(event, '/')

  // The address registered with the provider, not whatever host the request
  // claims to be for.
  const base = String(useRuntimeConfig().siteUrl || getRequestURL(event).origin).replace(/\/+$/, '')
  try {
    const { url, pending } = await beginSso(
      provider,
      `${base}/api/auth/sso/${provider.id}/callback`
    )
    await stashOAuthPending(event, 'ssoPending', pending)
    return sendRedirect(event, url)
  } catch (err) {
    console.warn(`[auth] sign-in with ${provider.id} could not start: ${(err as Error).message}`)
    return sendRedirect(event, '/login?sso=failed')
  }
})
