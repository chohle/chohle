// Start setting up two-factor sign-in: a new secret, as text and as a QR code
// for the authenticator app. Nothing is active until a code confirms it.
// Asks for the password, as switching it off does: whoever sits down at an
// unattended browser could otherwise tie the account to their own phone.
import { renderSVG } from 'uqr'
import { requirePasswordAgain } from '~~/server/utils/passwordAgain'
import { secretIsAvailable } from '~~/server/utils/secrets'
import { otpauthUri } from '~~/server/utils/totp'
import { beginTwoFactor } from '~~/server/utils/twoFactor'

export default defineEventHandler(async (event) => {
  const me = await requireUser(event)
  if (!secretIsAvailable()) {
    throw createError({ statusCode: 409, statusMessage: 'Set CHOHLE_SECRET to use two-factor' })
  }
  const db = useDb()
  // An account that only signs in with Google or Microsoft has no password.
  const account = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(me.id) as
    { password_hash: string } | undefined
  if (account?.password_hash) {
    const { password } = await readObjectBody<{ password?: unknown }>(event)
    await requirePasswordAgain(event, db, me, password, 'Password is incorrect')
  }
  const secret = beginTwoFactor(db, me.id)
  return { secret, qr: renderSVG(otpauthUri('chohle', me.username, secret), { border: 2 }) }
})
