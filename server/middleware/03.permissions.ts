// What the signed-in user may call, decided in one place rather than in every
// handler. Runs after the session guard, which established who is asking.
//
// - Members and accountants may only reach what shared/permissions.ts lists
//   for them: an endpoint that is not on the list is admin-only by default.
// - Where two-factor sign-in is mandatory, an account that has not set it up
//   may reach nothing but the setup.
import { mayCallApi, setupOnlyApi } from '~~/shared/permissions'
import { requestUser } from '~~/server/utils/sessionUser'
import { teamEnabled } from '~~/server/utils/users'

export default defineEventHandler((event) => {
  const user = requestUser(event)
  if (!user) return
  const path = event.path || ''
  if (!path.startsWith('/api/')) return

  // User management exists in company mode only (CHOHLE_TEAM).
  if (/^\/api\/team(\/|\?|$)/.test(path) && !teamEnabled()) {
    throw createError({ statusCode: 404, statusMessage: 'Company mode is off' })
  }
  if (user.needs2fa && !setupOnlyApi(path)) {
    throw createError({ statusCode: 403, statusMessage: 'Set up two-factor sign-in first' })
  }
  if (!mayCallApi(user.role, event.method, path)) {
    throw createError({ statusCode: 403, statusMessage: 'Not available for your account' })
  }
  if (user.role !== 'member') return
  // Members work in the sales pipeline. A procurement project, and everything
  // under it, is the admin's; the handlers for lists and new projects check
  // the direction themselves.
  // The id is read the way requireIdParam reads it, so "12.0" or "0xC" cannot
  // slip past as a different spelling of the same project.
  const segments = (path.split('?')[0] || '').split('/')
  const projectId = segments[2] === 'projects' ? Number(segments[3] || NaN) : NaN
  if (Number.isInteger(projectId)) {
    const row = useDb().prepare('SELECT direction FROM projects WHERE id = ?').get(projectId) as
      { direction: string } | undefined
    if (row?.direction === 'procurement') {
      throw createError({ statusCode: 403, statusMessage: 'Not available for your account' })
    }
  }
})
