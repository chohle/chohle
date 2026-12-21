// Refuse to start a production instance on the placeholder values shipped in
// .env.example. The session cookie is sealed with a key derived from
// NUXT_APP_SECRET, so a publicly known secret lets anyone forge an owner
// session without a password. Runs before every other plugin (00.c… sorts
// ahead of 00.migrate). Skipped in `nuxt dev`, which generates its own secret.
import { isPlaceholderSecret } from '~~/server/utils/secretGuard'

export default defineNitroPlugin(() => {
  if (import.meta.dev) return

  const config = useRuntimeConfig()
  const problems: string[] = []

  const appSecret = String(config.appSecret ?? '')
  if (appSecret.length < 32) {
    problems.push(
      process.env.NUXT_SESSION_PASSWORD
        ? 'NUXT_SESSION_PASSWORD is no longer read: rename it to NUXT_APP_SECRET.'
        : 'NUXT_APP_SECRET is missing or shorter than 32 characters.'
    )
  } else if (isPlaceholderSecret(appSecret)) {
    problems.push('NUXT_APP_SECRET is still the placeholder from .env.example.')
  }

  const dataSecret = process.env.CHOHLE_SECRET ?? ''
  if (dataSecret && isPlaceholderSecret(dataSecret)) {
    problems.push('CHOHLE_SECRET is still the placeholder from .env.example.')
  }

  if (!isDemo() && isPlaceholderSecret(String(config.adminPassword ?? ''))) {
    problems.push('NUXT_ADMIN_PASSWORD is still the placeholder from .env.example.')
  }

  if (!problems.length) return
  console.error(
    '[security] Refusing to start with insecure configuration:\n' +
      problems.map((p) => `  - ${p}`).join('\n') +
      '\nGenerate secrets with `openssl rand -base64 32` and set them in .env.'
  )
  process.exit(1)
})
