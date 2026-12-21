// Public: who an invitation link is for, so the page can greet them. Says
// nothing about links that are unknown, used up or expired.
import { userForInvite } from '~~/server/utils/users'

export default defineEventHandler((event) => {
  const user = userForInvite(useDb(), getRouterParam(event, 'token') ?? '')
  if (!user) throw createError({ statusCode: 404, statusMessage: 'This link is no longer valid' })
  return { name: user.name, username: user.username }
})
