// The signed-in user of a request, as the session guard verified it against
// the database (never as the cookie claims it).
import type { H3Event } from 'h3'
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

/** For endpoints only an admin may use, on top of the permission middleware. */
export async function requireAdmin(event: H3Event): Promise<SessionUser> {
  await requireUserSession(event)
  const user = requestUser(event)
  if (!user || user.role !== 'admin') {
    throw createError({ statusCode: 403, statusMessage: 'Admins only' })
  }
  return user
}
