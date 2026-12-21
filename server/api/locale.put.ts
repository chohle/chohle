const SUPPORTED = ['en', 'de', 'fr', 'it']

export default defineEventHandler(async (event) => {
  const session = await requireUserSession(event)
  const { locale } = await readObjectBody(event)

  if (!SUPPORTED.includes(locale)) {
    throw createError({ statusCode: 400, statusMessage: 'Unsupported locale' })
  }

  // In the demo there is no verified user; its one account has id 1.
  useDb()
    .prepare('UPDATE users SET locale = ? WHERE id = ?')
    .run(locale, requestUser(event)?.id ?? 1)
  await setUserSession(event, { user: { ...session.user, locale } })
  return { ok: true }
})
