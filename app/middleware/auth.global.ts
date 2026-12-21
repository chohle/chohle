import { mayOpenPage, MEMBER_HOME } from '~~/shared/permissions'

// Pages anyone may open without a session.
function isPublic(path: string): boolean {
  return path === '/login' || path.startsWith('/invite/')
}

export default defineNuxtRouteMiddleware((to) => {
  const { loggedIn, user } = useUserSession()
  if (!loggedIn.value) {
    return isPublic(to.path) ? undefined : navigateTo('/login')
  }
  if (to.path === '/login') return navigateTo('/')
  // A member is sent to their own start page instead of an area that is not
  // theirs. This is for orientation only; the server enforces the same list.
  if (!isPublic(to.path) && !mayOpenPage(user.value?.role, to.path)) {
    return navigateTo(MEMBER_HOME)
  }
})
