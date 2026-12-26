import { updateUser } from '../server/utils/users'
import Database from 'better-sqlite3'
import { createSign, generateKeyPairSync } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runMigrations } from '../server/utils/migrate'
import {
  beginSso,
  clearSsoCache,
  completeSso,
  identityOf,
  resolveSsoUser,
  tieSsoIdentity,
  ssoConfigProblem,
  ssoDomains,
  ssoProviders,
  type SsoProvider
} from '../server/utils/sso'

const TENANT = '11111111-2222-3333-4444-555555555555'
const google: SsoProvider = {
  id: 'google',
  issuer: 'https://accounts.google.com',
  clientId: 'client-1',
  clientSecret: 'secret-1'
}
const NOW = Date.parse('2026-06-01T12:00:00Z')

// A stand-in for the provider: its own signing key, discovery, keys and token endpoint.
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const other = generateKeyPairSync('rsa', { modulusLength: 2048 })
const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url')

function idToken(
  claims: Record<string, unknown>,
  opts: { key?: typeof privateKey; header?: object } = {}
) {
  const head = b64({ alg: 'RS256', kid: 'k1', ...opts.header })
  const body = b64({
    iss: google.issuer,
    aud: google.clientId,
    exp: NOW / 1000 + 600,
    iat: NOW / 1000,
    sub: 'g-123',
    email: 'anna@firma.ch',
    email_verified: true,
    hd: 'firma.ch',
    name: 'Anna Keller',
    ...claims
  })
  const signature = createSign('RSA-SHA256')
    .update(`${head}.${body}`)
    .sign(opts.key ?? privateKey)
    .toString('base64url')
  return `${head}.${body}.${signature}`
}

let tokenAnswer: (form: URLSearchParams) => { status: number; body: unknown }
let tokenRequest: URLSearchParams | undefined

const provider = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input)
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  if (url === `${google.issuer}/.well-known/openid-configuration`) {
    return json({
      issuer: google.issuer,
      authorization_endpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
      token_endpoint: 'https://oauth2.googleapis.com/token',
      jwks_uri: 'https://www.googleapis.com/oauth2/v3/certs'
    })
  }
  if (url === 'https://www.googleapis.com/oauth2/v3/certs') {
    return json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1' }] })
  }
  if (url === 'https://oauth2.googleapis.com/token') {
    tokenRequest = new URLSearchParams(String(init?.body))
    const answer = tokenAnswer(tokenRequest)
    return json(answer.body, answer.status)
  }
  return json({}, 404)
}) as typeof fetch

async function roundTrip(claims: Record<string, unknown> = {}, opts = {}) {
  const { url, pending } = await beginSso(
    google,
    'https://books.firma.ch/api/auth/sso/google/callback',
    provider
  )
  tokenAnswer = () => ({
    status: 200,
    body: { id_token: idToken({ nonce: pending.nonce, ...claims }, opts) }
  })
  return {
    url: new URL(url),
    pending,
    identity: completeSso(google, pending, 'the-code', provider, NOW)
  }
}

let db: Database.Database
beforeEach(() => {
  clearSsoCache()
  tokenRequest = undefined
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  db.exec(
    "INSERT INTO users (id, username, role, status, password_hash) VALUES (1, 'owner', 'admin', 'active', 'h')"
  )
  vi.stubEnv('CHOHLE_TEAM', 'true')
})
afterEach(() => vi.unstubAllEnvs())

describe('configuration', () => {
  it('offers a provider only when it is fully set up', () => {
    expect(ssoProviders({})).toEqual([])
    expect(ssoProviders({ CHOHLE_GOOGLE_CLIENT_ID: 'a' })).toEqual([])
    expect(
      ssoProviders({ CHOHLE_GOOGLE_CLIENT_ID: 'a', CHOHLE_GOOGLE_CLIENT_SECRET: 'b' })
    ).toEqual([
      { id: 'google', issuer: 'https://accounts.google.com', clientId: 'a', clientSecret: 'b' }
    ])
    expect(ssoConfigProblem({ CHOHLE_GOOGLE_CLIENT_ID: 'a' })).toMatch(/Google/)
  })

  it('takes Microsoft for one named directory only', () => {
    const ms = { CHOHLE_MICROSOFT_CLIENT_ID: 'a', CHOHLE_MICROSOFT_CLIENT_SECRET: 'b' }
    for (const tenant of [
      undefined,
      'common',
      'organizations',
      'firma.ch',
      '9188040d-6c67-4c5b-b112-36a304b66dad'
    ]) {
      expect(ssoProviders({ ...ms, CHOHLE_MICROSOFT_TENANT: tenant })).toEqual([])
      expect(ssoConfigProblem({ ...ms, CHOHLE_MICROSOFT_TENANT: tenant })).toMatch(/TENANT/)
    }
    expect(ssoProviders({ ...ms, CHOHLE_MICROSOFT_TENANT: TENANT })[0]).toMatchObject({
      id: 'microsoft',
      issuer: `https://login.microsoftonline.com/${TENANT}/v2.0`
    })
    expect(ssoConfigProblem({ ...ms, CHOHLE_MICROSOFT_TENANT: TENANT })).toBeNull()
  })

  it('reads the domains that may join', () => {
    expect(ssoDomains({})).toEqual([])
    expect(ssoDomains({ CHOHLE_SSO_DOMAINS: ' Firma.ch, @other.ch ,' })).toEqual([
      'firma.ch',
      'other.ch'
    ])
  })
})

describe('the round trip to the provider', () => {
  it('sends the browser off with state, nonce and a PKCE challenge, and reads who came back', async () => {
    const { url, pending, identity } = await roundTrip()
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth')
    expect(url.searchParams.get('client_id')).toBe('client-1')
    expect(url.searchParams.get('state')).toBe(pending.state)
    expect(url.searchParams.get('nonce')).toBe(pending.nonce)
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    expect(url.searchParams.get('redirect_uri')).toBe(pending.redirectUri)
    // The secret and the verifier never travel through the browser.
    expect(url.toString()).not.toContain('secret-1')
    expect(url.toString()).not.toContain(pending.verifier)

    expect(await identity).toEqual({
      subject: 'g-123',
      email: 'anna@firma.ch',
      name: 'Anna Keller'
    })
    expect(tokenRequest?.get('code')).toBe('the-code')
    expect(tokenRequest?.get('code_verifier')).toBe(pending.verifier)
    expect(tokenRequest?.get('client_secret')).toBe('secret-1')
  })

  it.each([
    ['signed by someone else', {}, { key: other.privateKey }],
    ['for another application', { aud: 'client-2' }, {}],
    ['for two applications', { aud: ['client-1', 'client-2'] }, {}],
    ['from another issuer', { iss: 'https://evil.example' }, {}],
    ['expired', { exp: NOW / 1000 - 3600 }, {}],
    ['from another attempt', { nonce: 'someone-elses' }, {}],
    ['with an unknown key', {}, { header: { kid: 'k2' } }],
    ['unsigned', {}, { header: { alg: 'none' } }],
    ['signed with a shared secret', {}, { header: { alg: 'HS256' } }],
    ['with an unconfirmed address', { email_verified: false }, {}],
    ['with an address confirmed as text', { email_verified: 'true' }, {}],
    ['without an address', { email: undefined }, {}],
    ['for a company address from a private Google account', { hd: undefined }, {}],
    ['for a company address from another organisation', { hd: 'other.ch' }, {}]
  ])('refuses an id token %s', async (_what, claims, opts) => {
    const { identity } = await roundTrip(claims, opts)
    await expect(identity).rejects.toMatchObject({ reason: 'failed' })
  })

  it('refuses a changed token and a refused code', async () => {
    const { pending, identity } = await roundTrip()
    await identity
    const [head, , signature] = idToken({ nonce: pending.nonce }).split('.')
    const forged = `${head}.${b64({ iss: google.issuer, aud: 'client-1', exp: NOW / 1000 + 600, nonce: pending.nonce, sub: 'g-1', email: 'owner@firma.ch', email_verified: true })}.${signature}`
    tokenAnswer = () => ({ status: 200, body: { id_token: forged } })
    await expect(completeSso(google, pending, 'c', provider, NOW)).rejects.toMatchObject({
      reason: 'failed'
    })
    tokenAnswer = () => ({ status: 400, body: { error: 'invalid_grant' } })
    await expect(completeSso(google, pending, 'c', provider, NOW)).rejects.toMatchObject({
      reason: 'failed'
    })
    tokenAnswer = () => ({ status: 200, body: {} })
    await expect(completeSso(google, pending, 'c', provider, NOW)).rejects.toMatchObject({
      reason: 'failed'
    })
  })

  it('takes a Gmail address from Google itself', () => {
    expect(
      identityOf(google, { sub: 's', email: 'Anna@Gmail.com', email_verified: true }).email
    ).toBe('anna@gmail.com')
  })

  it('takes the directory address for Microsoft', () => {
    const ms: SsoProvider = { ...google, id: 'microsoft' }
    expect(identityOf(ms, { sub: 's', preferred_username: 'Anna@Firma.ch', name: 'A' })).toEqual({
      subject: 's',
      email: 'anna@firma.ch',
      name: 'A'
    })
    expect(() => identityOf(ms, { sub: 's', preferred_username: 'anna' })).toThrow(/email/)
    expect(() => identityOf(ms, { preferred_username: 'anna@firma.ch' })).toThrow()
    // The free-text email field of a directory entry is nobody's proof.
    expect(() => identityOf(ms, { sub: 's', email: 'chef@firma.ch' })).toThrow(/email/)
    expect(
      identityOf(ms, { sub: 's', email: 'chef@firma.ch', preferred_username: 'eve@firma.ch' }).email
    ).toBe('eve@firma.ch')
  })
})

describe('finding the account', () => {
  const anna = { subject: 'g-123', email: 'anna@firma.ch', name: 'Anna Keller' }
  const invite = (email: string, status = 'invited') =>
    Number(
      db
        .prepare(
          "INSERT INTO users (username, name, email, role, status) VALUES (?, 'Anna', ?, 'member', ?)"
        )
        .run(email, email, status).lastInsertRowid
    )

  it('refuses someone nobody invited', () => {
    expect(() => resolveSsoUser(db, 'google', anna, [])).toThrow(/No account/)
    expect(db.prepare('SELECT COUNT(*) AS n FROM users').get()).toEqual({ n: 1 })
  })

  it('accepts an invitation by signing in with the invited address', () => {
    const id = invite('anna@firma.ch')
    db.prepare(
      "INSERT INTO user_invites (user_id, token_hash, expires_at) VALUES (?, 'h', '2030-01-01')"
    ).run(id)
    expect(resolveSsoUser(db, 'google', anna, [])).toMatchObject({
      id,
      status: 'active',
      role: 'member'
    })
    expect(db.prepare('SELECT COUNT(*) AS n FROM user_invites').get()).toEqual({ n: 0 })
  })

  it('finds the admin by a username that is the address', () => {
    db.prepare("UPDATE users SET username = 'anna@firma.ch' WHERE id = 1").run()
    expect(resolveSsoUser(db, 'google', anna, [])).toMatchObject({ id: 1, role: 'admin' })
  })

  it('knows the provider account from then on, whatever address it carries', () => {
    const id = invite('anna@firma.ch')
    resolveSsoUser(db, 'google', anna, [])
    // The same Google account under a new address is still Anna...
    expect(
      resolveSsoUser(db, 'google', { ...anna, email: 'anna.keller@firma.ch' }, [])
    ).toMatchObject({ id })
    // ...and another Google account that now carries her old address is not.
    expect(() => resolveSsoUser(db, 'google', { ...anna, subject: 'g-999' }, [])).toThrow(
      /another provider account/
    )
    // Nor is an account at the other provider with that address.
    expect(() => resolveSsoUser(db, 'microsoft', { ...anna, subject: 'ms-1' }, [])).toThrow(
      /another provider account/
    )
  })

  it('lets an admin lift the tie by disabling and enabling the account', () => {
    const id = invite('anna@firma.ch')
    resolveSsoUser(db, 'google', anna, [])
    updateUser(db, id, { disabled: true })
    updateUser(db, id, { disabled: false })
    const next = { ...anna, subject: 'g-999' }
    expect(resolveSsoUser(db, 'google', next, [])).toMatchObject({ id, status: 'active' })
    // The old provider account is the stranger now.
    expect(() => resolveSsoUser(db, 'google', anna, [])).toThrow(/another provider account/)
  })

  it('keeps the tie of a disabled account, so its owner gets no new account under another address', () => {
    const id = invite('anna@firma.ch')
    resolveSsoUser(db, 'google', anna, ['firma.ch'])
    updateUser(db, id, { disabled: true })
    const renamed = { ...anna, email: 'anna.new@firma.ch' }
    expect(() => resolveSsoUser(db, 'google', renamed, ['firma.ch'])).toThrow(/may not sign in/)
    expect(db.prepare('SELECT COUNT(*) AS n FROM users').get()).toEqual({ n: 2 })
  })

  it('ties an account with two-factor sign-in only after the code', () => {
    const id = invite('anna@firma.ch')
    db.prepare("UPDATE users SET status = 'active', totp_enabled = 1 WHERE id = ?").run(id)
    const ties = () => db.prepare('SELECT COUNT(*) AS n FROM user_identities').get()

    expect(resolveSsoUser(db, 'google', anna, [])).toMatchObject({ id, pendingTie: true })
    expect(ties()).toEqual({ n: 0 })
    tieSsoIdentity(db, id, 'google', anna.subject)
    tieSsoIdentity(db, id, 'microsoft', 'ms-1') // a second one is not added
    expect(ties()).toEqual({ n: 1 })
    expect(resolveSsoUser(db, 'google', anna, [])).not.toHaveProperty('pendingTie')
  })

  it('lets people of an allowed domain join as members, in company mode only', () => {
    expect(() => resolveSsoUser(db, 'google', anna, ['other.ch'])).toThrow(/No account/)
    // The domain is compared whole: a look-alike does not pass.
    expect(() =>
      resolveSsoUser(db, 'google', { ...anna, email: 'eve@notfirma.ch' }, ['firma.ch'])
    ).toThrow()
    expect(() =>
      resolveSsoUser(db, 'google', { ...anna, email: 'eve@firma.ch.evil.com' }, ['firma.ch'])
    ).toThrow()

    vi.stubEnv('CHOHLE_TEAM', 'false')
    expect(() => resolveSsoUser(db, 'google', anna, ['firma.ch'])).toThrow(/No account/)

    vi.stubEnv('CHOHLE_TEAM', 'true')
    const user = resolveSsoUser(db, 'google', anna, ['firma.ch'])
    expect(user).toMatchObject({
      username: 'anna@firma.ch',
      role: 'member',
      status: 'active',
      password_hash: ''
    })
    expect(resolveSsoUser(db, 'google', anna, ['firma.ch']).id).toBe(user.id)
  })

  it('lets an account without a password back in after it was disabled and enabled again', () => {
    const id = invite('anna@firma.ch')
    resolveSsoUser(db, 'google', anna, [])
    // What Settings > Team does: disabling, then enabling, leaves "invited".
    db.prepare("UPDATE users SET status = 'invited' WHERE id = ?").run(id)
    expect(resolveSsoUser(db, 'google', anna, [])).toMatchObject({ id, status: 'active' })
  })

  it('keeps a disabled account out, and a member while company mode is off', () => {
    const id = invite('anna@firma.ch', 'disabled')
    expect(() => resolveSsoUser(db, 'google', anna, ['firma.ch'])).toThrow(/disabled/)
    db.prepare("UPDATE users SET status = 'active' WHERE id = ?").run(id)
    resolveSsoUser(db, 'google', anna, [])
    db.prepare("UPDATE users SET status = 'disabled' WHERE id = ?").run(id)
    expect(() => resolveSsoUser(db, 'google', anna, [])).toThrow(/may not sign in/)
    db.prepare("UPDATE users SET status = 'active' WHERE id = ?").run(id)
    vi.stubEnv('CHOHLE_TEAM', 'false')
    expect(() => resolveSsoUser(db, 'google', anna, [])).toThrow(/may not sign in/)
  })
})
