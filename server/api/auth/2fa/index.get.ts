// The signed-in user's two-factor state.
import { secretIsAvailable } from '~~/server/utils/secrets'
import { recoveryCodesLeft, twoFactorEnabled, twoFactorRequired } from '~~/server/utils/twoFactor'

export default defineEventHandler(async (event) => {
  const me = await requireUser(event)
  const db = useDb()
  return {
    enabled: twoFactorEnabled(db, me.id),
    required: twoFactorRequired(db),
    recoveryCodesLeft: recoveryCodesLeft(db, me.id),
    // The secret is encrypted with CHOHLE_SECRET; without it there is no setup.
    available: secretIsAvailable(),
    // Setup asks for it; an account that only signs in with Google or Microsoft has none.
    hasPassword: !!(
      db.prepare('SELECT password_hash FROM users WHERE id = ?').get(me.id) as
        { password_hash: string } | undefined
    )?.password_hash
  }
})
