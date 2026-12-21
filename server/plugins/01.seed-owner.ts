import { PLACEHOLDER_PASSWORD } from '~~/server/utils/secretGuard'

export default defineNitroPlugin(async () => {
  // Demo sandboxes seed their own owner from the template; no shared db here.
  if (isDemo()) return
  const db = useDb()
  const { adminUsername, adminPassword } = useRuntimeConfig()
  const owner = db.prepare('SELECT password_hash FROM owner WHERE id = 1').get() as
    { password_hash: string } | undefined

  if (owner) {
    // NUXT_ADMIN_PASSWORD only seeds the account, so an instance first started
    // on the .env.example placeholder keeps accepting it after .env is fixed.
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
    db.prepare('UPDATE owner SET password_hash = ? WHERE id = 1').run(
      await hashPassword(adminPassword)
    )
    console.warn(
      '[security] The owner account still used the placeholder password; ' +
        'it has been replaced with NUXT_ADMIN_PASSWORD.'
    )
    return
  }

  if (!adminUsername || !adminPassword) return

  const hash = await hashPassword(adminPassword)
  db.prepare('INSERT INTO owner (id, username, password_hash) VALUES (1, ?, ?)').run(
    adminUsername,
    hash
  )
  console.log('[auth] seeded owner account')
})
