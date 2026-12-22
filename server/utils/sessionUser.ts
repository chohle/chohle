// The signed-in user of a request, as the session guard verified it against
// the database (never as the cookie claims it).
import { createError, type H3Event } from 'h3'
import type { Role } from '~~/shared/permissions'

export interface SessionUser {
  id: number
  username: string
  role: Role
  /** Two-factor is mandatory here and this account has not set it up yet. */
  needs2fa?: boolean
}

/** The user object kept in the session cookie, for the UI. */
export function sessionUserOf(user: {
  id: number
  username: string
  name: string
  role: Role
  locale: string
}) {
  return {
    id: user.id,
    username: user.username,
    name: user.name,
    role: user.role,
    locale: user.locale
  }
}

export function requestUser(event: H3Event): SessionUser | undefined {
  return event.context.user as SessionUser | undefined
}

/** The id of the session this request came in on, as the guard found it. */
export function currentSessionId(event: H3Event): number | null {
  return (event.context.sessionId as number | undefined) ?? null
}

/** The signed-in user, for endpoints that act on the caller's own account. */
export async function requireUser(event: H3Event): Promise<SessionUser> {
  await requireUserSession(event)
  const user = requestUser(event)
  if (!user) throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  return user
}

/** True for a member: they work in the sales pipeline only, procurement is the admin's. */
export function salesOnly(event: H3Event): boolean {
  return requestUser(event)?.role === 'member'
}

/** Refuse a member anything that concerns a procurement project. */
export function requireDirectionAccess(event: H3Event, direction: unknown): void {
  if (direction === 'procurement' && salesOnly(event)) {
    throw createError({ statusCode: 403, statusMessage: 'Not available for your account' })
  }
}

/** For endpoints only an admin may use, on top of the permission middleware. */
export async function requireAdmin(event: H3Event): Promise<SessionUser> {
  await requireUserSession(event)
  const user = requestUser(event)
  if (!user || user.role !== 'admin') {
    throw createError({ statusCode: 403, statusMessage: 'Admins only' })
  }
  return user
}
