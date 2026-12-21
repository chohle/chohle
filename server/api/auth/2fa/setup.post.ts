// Start setting up two-factor sign-in: a new secret, as text and as a QR code
// for the authenticator app. Nothing is active until a code confirms it.
import { renderSVG } from 'uqr'
import { secretIsAvailable } from '~~/server/utils/secrets'
import { otpauthUri } from '~~/server/utils/totp'
import { beginTwoFactor } from '~~/server/utils/twoFactor'

export default defineEventHandler(async (event) => {
  await requireUserSession(event)
  const me = requestUser(event)
  if (!me) throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  if (!secretIsAvailable()) {
    throw createError({ statusCode: 409, statusMessage: 'Set CHOHLE_SECRET to use two-factor' })
  }
  const secret = beginTwoFactor(useDb(), me.id)
  return { secret, qr: renderSVG(otpauthUri('chohle', me.username, secret), { border: 2 }) }
})
