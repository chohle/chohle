import type { H3Event } from 'h3'

// OAuth round-trip state (client secret, PKCE verifier, state) lives under the
// session's `secure` key, which nuxt-auth-utils never returns to the browser.
type PendingKey = 'gmailPending' | 'outlookPending'

export async function stashOAuthPending(event: H3Event, key: PendingKey, value: object) {
  await setUserSession(event, { secure: { [key]: value } })
}

/**
 * Read and remove the pending flow. setUserSession only merges and cannot
 * delete a key, so the session is rewritten without it; that is what makes the
 * state single-use.
 */
export async function takeOAuthPending<T>(event: H3Event, key: PendingKey): Promise<T | undefined> {
  const session = await getUserSession(event)
  const secure = { ...((session.secure ?? {}) as Record<string, unknown>) }
  const pending = secure[key] as T | undefined
  delete secure[key]
  const { id: _id, secure: _secure, ...rest } = session
  // Also drop copies older versions stored at the top level of the session.
  delete (rest as Record<string, unknown>)[key]
  await replaceUserSession(event, { ...rest, secure })
  return pending
}
