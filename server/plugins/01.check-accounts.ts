// Accounts are created with `chohle admin:create`, never from the environment.
// At start this only looks at what is there: it says how to create the first
// admin, and it refuses to run a production instance whose admin still has
// the password that older versions shipped as a default in .env.sample.
import { PLACEHOLDER_PASSWORD } from '~~/server/utils/secretGuard'
import { ssoConfigProblem } from '~~/server/utils/sso'

export default defineNitroPlugin(async () => {
  // Demo sandboxes bring their own account from the template.
  if (isDemo()) return
  const sso = ssoConfigProblem()
  if (sso) console.warn(`[auth] ${sso}. The sign-in button is not shown until then.`)
  const admins = useDb()
    .prepare("SELECT username, password_hash FROM users WHERE role = 'admin' AND status = 'active'")
    .all() as Array<{ username: string; password_hash: string }>

  if (!admins.length) {
    // The production image has the `chohle` command; a checkout runs the
    // same script through yarn.
    const command = import.meta.dev
      ? 'yarn chohle admin:create <username> (in Docker: docker compose exec app yarn chohle admin:create <username>)'
      : 'chohle admin:create <username>'
    console.warn(`[auth] There is no admin account yet. Create one with: ${command}`)
    return
  }
  if (import.meta.dev) return

  for (const admin of admins) {
    if (admin.password_hash && (await verifyPassword(admin.password_hash, PLACEHOLDER_PASSWORD))) {
      console.error(
        `[security] The admin "${admin.username}" still has the publicly known password "${PLACEHOLDER_PASSWORD}". ` +
          `Give it a real one with: chohle admin:create ${admin.username} --reset ` +
          '(with Docker: docker compose run --rm app chohle admin:create ... --reset, see docs/UPGRADING.md)'
      )
      process.exit(1)
    }
  }
})
