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
    available: secretIsAvailable()
  }
})
