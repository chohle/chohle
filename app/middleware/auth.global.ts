import { homeFor, mayOpenPage, TWO_FACTOR_PAGE } from '~~/shared/permissions'

// Pages anyone may open without a session.
function isPublic(path: string): boolean {
  return path === '/login' || path.startsWith('/invite/')
}

export default defineNuxtRouteMiddleware(async (to, from) => {
  const { loggedIn, user, fetch: refreshSession } = useUserSession()
  // What an account may do can change while its app is open: a new role, a
  // disabled account, two-factor made mandatory. The server already applies
  // it; ask again on each move between pages so the navigation follows.
  if (import.meta.client && loggedIn.value && to.path !== from.path) {
    await refreshSession().catch(() => {})
  }
  if (!loggedIn.value) {
    return isPublic(to.path) ? undefined : navigateTo('/login')
  }
  if (to.path === '/login') return navigateTo('/')
  // Mandatory two-factor not set up yet: there is only one place to go.
  if (user.value?.needs2fa) {
    return to.path === TWO_FACTOR_PAGE ? undefined : navigateTo(TWO_FACTOR_PAGE)
  }
  // A member or accountant is sent to their own start page instead of an area
  // that is not theirs. This is for orientation only; the server enforces the same list.
  if (!isPublic(to.path) && !mayOpenPage(user.value?.role, to.path)) {
    return navigateTo(homeFor(user.value?.role))
  }
})
