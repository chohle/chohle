// Public on purpose: the login page asks which sign-in buttons to show.
import { ssoProviders } from '~~/server/utils/sso'

export default defineEventHandler(() => ({ providers: ssoProviders().map((p) => p.id) }))
