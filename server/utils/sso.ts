// Sign-in with Google or Microsoft (OpenID Connect, authorization code flow
// with PKCE). Switched on by the client id and secret in the environment; the
// account itself stays a chohle account, found by the address the provider
// vouches for.
import { createHash, createPublicKey, randomBytes, verify, type JsonWebKeyInput } from 'node:crypto'
import type { Database } from 'better-sqlite3'
import { twoFactorEnabled } from './twoFactor'
import { maySignIn, teamEnabled } from './users'
import type { Role } from '../../shared/permissions'

export type SsoProviderId = 'google' | 'microsoft'

export interface SsoProvider {
  id: SsoProviderId
  issuer: string
  clientId: string
  clientSecret: string
}

type Env = Record<string, string | undefined>
type Fetch = typeof fetch

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
/** Domains whose addresses Google itself hands out. */
const GOOGLE_OWN = ['gmail.com', 'googlemail.com']
/** The directory of private Microsoft accounts: not an organisation. */
const MICROSOFT_CONSUMERS = '9188040d-6c67-4c5b-b112-36a304b66dad'

/** The providers this instance offers, from the environment. */
export function ssoProviders(env: Env = process.env): SsoProvider[] {
  const providers: SsoProvider[] = []
  const google = [env.CHOHLE_GOOGLE_CLIENT_ID?.trim(), env.CHOHLE_GOOGLE_CLIENT_SECRET?.trim()]
  if (google[0] && google[1]) {
    providers.push({
      id: 'google',
      issuer: 'https://accounts.google.com',
      clientId: google[0],
      clientSecret: google[1]
    })
  }
  const clientId = env.CHOHLE_MICROSOFT_CLIENT_ID?.trim()
  const clientSecret = env.CHOHLE_MICROSOFT_CLIENT_SECRET?.trim()
  const tenant = env.CHOHLE_MICROSOFT_TENANT?.trim().toLowerCase()
  // Only one named directory. With "common" any Microsoft account in the
  // world could sign in, and the address such a token carries is not one
  // Microsoft vouches for.
  if (clientId && clientSecret && tenant && UUID.test(tenant) && tenant !== MICROSOFT_CONSUMERS) {
    providers.push({
      id: 'microsoft',
      issuer: `https://login.microsoftonline.com/${tenant}/v2.0`,
      clientId,
      clientSecret
    })
  }
  return providers
}

/** What is set but cannot be used, as a sentence for the server log. */
export function ssoConfigProblem(env: Env = process.env): string | null {
  const set = (name: string) => !!env[name]?.trim()
  if (set('CHOHLE_GOOGLE_CLIENT_ID') !== set('CHOHLE_GOOGLE_CLIENT_SECRET')) {
    return 'Sign-in with Google needs both CHOHLE_GOOGLE_CLIENT_ID and CHOHLE_GOOGLE_CLIENT_SECRET'
  }
  if (set('CHOHLE_MICROSOFT_CLIENT_ID') || set('CHOHLE_MICROSOFT_CLIENT_SECRET')) {
    if (!set('CHOHLE_MICROSOFT_CLIENT_ID') || !set('CHOHLE_MICROSOFT_CLIENT_SECRET')) {
      return 'Sign-in with Microsoft needs both CHOHLE_MICROSOFT_CLIENT_ID and CHOHLE_MICROSOFT_CLIENT_SECRET'
    }
    const tenant = env.CHOHLE_MICROSOFT_TENANT?.trim().toLowerCase() ?? ''
    if (!UUID.test(tenant) || tenant === MICROSOFT_CONSUMERS) {
      return 'Sign-in with Microsoft needs CHOHLE_MICROSOFT_TENANT set to the directory (tenant) id of your organisation'
    }
  }
  return null
}

/** Email domains whose people get a member account on their first sign-in. */
export function ssoDomains(env: Env = process.env): string[] {
  return (env.CHOHLE_SSO_DOMAINS ?? '')
    .split(',')
    .map((d) => d.trim().toLowerCase().replace(/^@/, ''))
    .filter(Boolean)
}

export class SsoError extends Error {
  constructor(
    /** Shown on the login page as login.sso.<reason>. */
    public reason: 'failed' | 'noAccount' | 'disabled',
    message: string
  ) {
    super(message)
  }
}

// --- Talking to the provider ------------------------------------------------

interface Discovery {
  issuer: string
  authorization_endpoint: string
  token_endpoint: string
  jwks_uri: string
}

const HOUR = 60 * 60 * 1000
const cache = new Map<string, { at: number; value: unknown }>()

async function getJson<T>(url: string, fetchImpl: Fetch, fresh = false): Promise<T> {
  const hit = cache.get(url)
  if (!fresh && hit && Date.now() - hit.at < HOUR) return hit.value as T
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(10_000) })
  if (!res.ok) throw new SsoError('failed', `${url} answered ${res.status}`)
  const value = (await res.json()) as T
  cache.set(url, { at: Date.now(), value })
  return value
}

export function clearSsoCache(): void {
  cache.clear()
}

async function discover(provider: SsoProvider, fetchImpl: Fetch): Promise<Discovery> {
  const doc = await getJson<Discovery>(
    `${provider.issuer}/.well-known/openid-configuration`,
    fetchImpl
  )
  if (doc.issuer !== provider.issuer) {
    throw new SsoError('failed', `The provider names itself ${doc.issuer}`)
  }
  return doc
}

const b64url = (buf: Buffer) => buf.toString('base64url')

/** What the browser has to bring back: kept in the session until the callback. */
export interface SsoPending {
  provider: SsoProviderId
  state: string
  nonce: string
  verifier: string
  redirectUri: string
}

/** Start a sign-in: where to send the browser, and what to remember meanwhile. */
export async function beginSso(
  provider: SsoProvider,
  redirectUri: string,
  fetchImpl: Fetch = fetch
): Promise<{ url: string; pending: SsoPending }> {
  const { authorization_endpoint } = await discover(provider, fetchImpl)
  const pending: SsoPending = {
    provider: provider.id,
    state: b64url(randomBytes(24)),
    nonce: b64url(randomBytes(24)),
    verifier: b64url(randomBytes(48)),
    redirectUri
  }
  const url = new URL(authorization_endpoint)
  url.search = new URLSearchParams({
    client_id: provider.clientId,
    response_type: 'code',
    scope: 'openid email profile',
    redirect_uri: redirectUri,
    state: pending.state,
    nonce: pending.nonce,
    code_challenge: b64url(createHash('sha256').update(pending.verifier).digest()),
    code_challenge_method: 'S256',
    // Always ask which account: a shared computer must not sign the next
    // person in as the previous one.
    prompt: 'select_account'
  }).toString()
  return { url: url.toString(), pending }
}

export interface SsoIdentity {
  subject: string
  email: string
  name: string
}

/** Finish a sign-in: trade the code for an id token and say who it names. */
export async function completeSso(
  provider: SsoProvider,
  pending: SsoPending,
  code: string,
  fetchImpl: Fetch = fetch,
  now: number = Date.now()
): Promise<SsoIdentity> {
  const doc = await discover(provider, fetchImpl)
  const res = await fetchImpl(doc.token_endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: pending.redirectUri,
      client_id: provider.clientId,
      client_secret: provider.clientSecret,
      code_verifier: pending.verifier
    }).toString(),
    signal: AbortSignal.timeout(10_000)
  })
  if (!res.ok) throw new SsoError('failed', `The provider refused the code (${res.status})`)
  const { id_token } = (await res.json()) as { id_token?: unknown }
  if (typeof id_token !== 'string') throw new SsoError('failed', 'No id token in the answer')

  const claims = await verifyIdToken(provider, id_token, pending.nonce, doc, fetchImpl, now)
  return identityOf(provider, claims)
}

type Claims = Record<string, unknown>

function decodePart(part: string | undefined): Record<string, unknown> {
  try {
    const value = JSON.parse(Buffer.from(part ?? '', 'base64url').toString('utf8'))
    if (value && typeof value === 'object' && !Array.isArray(value)) return value
  } catch {
    // Falls through to the error below.
  }
  throw new SsoError('failed', 'The id token cannot be read')
}

/** Check an id token: signed by the provider, for this app, for this attempt, not expired. */
export async function verifyIdToken(
  provider: SsoProvider,
  token: string,
  nonce: string,
  doc: Pick<Discovery, 'jwks_uri'>,
  fetchImpl: Fetch = fetch,
  now: number = Date.now()
): Promise<Claims> {
  const [head, body, signature, ...rest] = token.split('.')
  if (!head || !body || !signature || rest.length) {
    throw new SsoError('failed', 'The id token cannot be read')
  }
  const header = decodePart(head)
  // One algorithm, the one both providers use. Anything else (none, a shared
  // secret) is not a signature of theirs.
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') {
    throw new SsoError('failed', 'The id token is not signed the expected way')
  }
  const findKey = async (fresh: boolean) => {
    const { keys } = await getJson<{ keys?: Array<JsonWebKeyInput['key'] & { kid?: string }> }>(
      doc.jwks_uri,
      fetchImpl,
      fresh
    )
    return (keys ?? []).find((k) => k.kid === header.kid && k.kty === 'RSA')
  }
  // Providers rotate their keys: an unknown one is looked up once more.
  const jwk = (await findKey(false)) ?? (await findKey(true))
  if (!jwk) throw new SsoError('failed', 'The id token is signed with an unknown key')
  const ok = verify(
    'RSA-SHA256',
    Buffer.from(`${head}.${body}`),
    createPublicKey({ key: jwk, format: 'jwk' }),
    Buffer.from(signature, 'base64url')
  )
  if (!ok) throw new SsoError('failed', 'The id token signature is wrong')

  const claims = decodePart(body)
  const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud]
  const seconds = Math.floor(now / 1000)
  if (claims.iss !== provider.issuer) throw new SsoError('failed', 'The id token is from elsewhere')
  if (!audience.includes(provider.clientId) || audience.length !== 1) {
    throw new SsoError('failed', 'The id token is for another application')
  }
  if (typeof claims.exp !== 'number' || claims.exp < seconds - 60) {
    throw new SsoError('failed', 'The id token has expired')
  }
  if (typeof claims.iat === 'number' && claims.iat > seconds + 300) {
    throw new SsoError('failed', 'The id token is from the future')
  }
  if (!nonce || claims.nonce !== nonce) {
    throw new SsoError('failed', 'The id token belongs to another attempt')
  }
  return claims
}

/** The account an id token names, if the provider vouches for its address. */
export function identityOf(provider: SsoProvider, claims: Claims): SsoIdentity {
  const subject = typeof claims.sub === 'string' ? claims.sub : ''
  let email = ''
  if (provider.id === 'google') {
    // Google says whether it has checked the address. Unchecked, anyone could
    // claim someone else's. For an organisation's domain that is not enough:
    // a private Google account can be opened on such an address and outlives
    // the mailbox. Only the organisation's own Google Workspace (the hd claim)
    // vouches for who holds it today.
    if (claims.email_verified === true && typeof claims.email === 'string') {
      const domain = claims.email.trim().toLowerCase().split('@')[1] ?? ''
      if (GOOGLE_OWN.includes(domain) || claims.hd === domain) email = claims.email
    }
  } else {
    // One directory only (see ssoProviders). The sign-in name, which has to
    // be in a domain the directory has proven to own, and not the free-text
    // "email" field anyone who edits users there could set to any address.
    if (typeof claims.preferred_username === 'string') email = claims.preferred_username
  }
  email = email.trim().toLowerCase()
  if (!subject || !EMAIL.test(email) || email.length > 200) {
    throw new SsoError('failed', 'The provider did not confirm an email address')
  }
  const name = typeof claims.name === 'string' ? claims.name.trim().slice(0, 80) : ''
  return { subject, email, name }
}

// --- Finding the chohle account ---------------------------------------------

export interface SsoUser {
  id: number
  username: string
  name: string
  role: Role
  status: 'invited' | 'active' | 'disabled'
  locale: string
  password_hash: string
}

const FIELDS = 'id, username, name, role, status, locale, password_hash'

/**
 * The account for a confirmed identity:
 * - the one this provider account signed in to before;
 * - else the one with that address, which is then tied to the provider
 *   account (an invitation is thereby accepted);
 * - else, in company mode and for an address in CHOHLE_SSO_DOMAINS, a new
 *   member.
 */
export function resolveSsoUser(
  db: Database,
  provider: SsoProviderId,
  identity: SsoIdentity,
  domains: string[] = ssoDomains()
): SsoUser & { pendingTie?: true } {
  return db.transaction(() => {
    let user = db
      .prepare(
        `SELECT ${FIELDS} FROM users WHERE id =
           (SELECT user_id FROM user_identities WHERE provider = ? AND subject = ?)`
      )
      .get(provider, identity.subject) as SsoUser | undefined
    let pendingTie = false

    if (!user) {
      const matches = db
        .prepare(`SELECT ${FIELDS} FROM users WHERE email = ? COLLATE NOCASE OR username = ?`)
        .all(identity.email, identity.email) as SsoUser[]
      if (matches.length > 1) {
        throw new SsoError('failed', `More than one account uses ${identity.email}`)
      }
      user = matches[0]
      if (!user && teamEnabled() && domains.includes(identity.email.split('@')[1]!)) {
        const { lastInsertRowid } = db
          .prepare(
            "INSERT INTO users (username, name, email, role, status) VALUES (?, ?, ?, 'member', 'active')"
          )
          .run(identity.email, identity.name || identity.email, identity.email)
        user = db
          .prepare(`SELECT ${FIELDS} FROM users WHERE id = ?`)
          .get(lastInsertRowid) as SsoUser
      }
      if (!user) throw new SsoError('noAccount', `No account for ${identity.email}`)
      if (user.status === 'disabled') throw new SsoError('disabled', 'The account is disabled')
      // One provider account per chohle account. An address can change
      // hands; whoever holds it later, at this provider or another, must not
      // get into an account that someone else already signs in to. An admin
      // lifts the tie by disabling the account and enabling it again (updateUser).
      if (db.prepare('SELECT 1 FROM user_identities WHERE user_id = ?').get(user.id)) {
        throw new SsoError('failed', 'The account is tied to another provider account')
      }
      // With two-factor sign-in the tie waits for the code (tieSsoIdentity):
      // holding the address alone must not bind the account to a stranger's
      // provider account.
      if (twoFactorEnabled(db, user.id)) pendingTie = true
      else tieSsoIdentity(db, user.id, provider, identity.subject)
    }
    if (user.status === 'invited') {
      // Signing in with the invited address is accepting the invitation. The
      // same goes for an account without a password that was disabled and
      // enabled again, which leaves it "invited".
      db.prepare("UPDATE users SET status = 'active' WHERE id = ?").run(user.id)
      db.prepare('DELETE FROM user_invites WHERE user_id = ?').run(user.id)
      user = { ...user, status: 'active' }
    }
    if (!maySignIn(user)) throw new SsoError('disabled', 'The account may not sign in')
    return pendingTie ? { ...user, pendingTie: true as const } : user
  })()
}

/** Ties a provider account to a chohle account that has none yet. */
export function tieSsoIdentity(
  db: Database,
  userId: number,
  provider: SsoProviderId,
  subject: string
): void {
  db.prepare(
    `INSERT INTO user_identities (user_id, provider, subject)
     SELECT ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM user_identities WHERE user_id = ?)`
  ).run(userId, provider, subject, userId)
}
