// Members may only reach what shared/permissions.ts lists for them. Checked
// here, in one place, rather than in every handler: an endpoint that is not on
// the list is admin-only by default. Runs after the session guard, which
// established who is asking.
import { memberMayCallApi } from '~~/shared/permissions'
import { requestUser } from '~~/server/utils/sessionUser'

export default defineEventHandler((event) => {
  const user = requestUser(event)
  if (!user || user.role !== 'member') return
  const path = event.path || ''
  if (!path.startsWith('/api/')) return
  if (!memberMayCallApi(event.method, path)) {
    throw createError({ statusCode: 403, statusMessage: 'Not available for your account' })
  }
})
