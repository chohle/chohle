import { PLACEHOLDER_PASSWORD } from '~~/server/utils/secretGuard'

const MIN_OWNER_PASSWORD_LENGTH = 10

export default defineNitroPlugin(async () => {
  // Demo sandboxes seed their own owner from the template; no shared db here.
  if (isDemo()) return
  const db = useDb()
  const { adminUsername, adminPassword } = useRuntimeConfig()
  const owner = db.prepare('SELECT password_hash FROM users WHERE id = 1').get() as
    { password_hash: string } | undefined

  if (owner) {
    // NUXT_ADMIN_PASSWORD only seeds the account, so an instance first started
    // on the .env.sample placeholder keeps accepting it after .env is fixed.
    // Retire it here instead of leaving a publicly known login in place.
    if (import.meta.dev || !(await verifyPassword(owner.password_hash, PLACEHOLDER_PASSWORD))) {
      return
    }
    if (!adminPassword) {
      console.error(
        `[security] The owner account still uses the placeholder password "${PLACEHOLDER_PASSWORD}". ` +
          'Set NUXT_ADMIN_PASSWORD to a real password in .env and start again.'
      )
      process.exit(1)
    }
    // 00.check-secrets has already refused a placeholder NUXT_ADMIN_PASSWORD.
    db.prepare('UPDATE users SET password_hash = ? WHERE id = 1').run(
      await hashPassword(adminPassword)
    )
    console.warn(
      '[security] The owner account still used the placeholder password; ' +
        'it has been replaced with NUXT_ADMIN_PASSWORD.'
    )
    return
  }

  // The .env account only starts an empty workspace. Once there are users, a
  // removed first admin must stay removed across restarts.
  if ((db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n > 0) return
  if (!adminUsername || !adminPassword) return

  // The login is the only thing between the internet and the books.
  if (!import.meta.dev && [...adminPassword].length < MIN_OWNER_PASSWORD_LENGTH) {
    console.error(
      `[security] NUXT_ADMIN_PASSWORD is too short. Use at least ${MIN_OWNER_PASSWORD_LENGTH} characters.`
    )
    process.exit(1)
  }

  const hash = await hashPassword(adminPassword)
  // The account from .env is the first admin. Everyone else is invited by an
  // admin in Settings.
  db.prepare(
    "INSERT INTO users (id, username, password_hash, role, status) VALUES (1, ?, ?, 'admin', 'active')"
  ).run(adminUsername, hash)
  console.log('[auth] seeded owner account')
})
