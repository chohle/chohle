// What the signed-in user may call, decided in one place rather than in every
// handler. Runs after the session guard, which established who is asking.
//
// - Members may only reach what shared/permissions.ts lists for them: an
//   endpoint that is not on the list is admin-only by default.
// - Where two-factor sign-in is mandatory, an account that has not set it up
//   may reach nothing but the setup.
import { memberMayCallApi, setupOnlyApi } from '~~/shared/permissions'
import { requestUser } from '~~/server/utils/sessionUser'

export default defineEventHandler((event) => {
  const user = requestUser(event)
  if (!user) return
  const path = event.path || ''
  if (!path.startsWith('/api/')) return

  if (user.needs2fa && !setupOnlyApi(path)) {
    throw createError({ statusCode: 403, statusMessage: 'Set up two-factor sign-in first' })
  }
  if (user.role === 'member' && !memberMayCallApi(event.method, path)) {
    throw createError({ statusCode: 403, statusMessage: 'Not available for your account' })
  }
})
