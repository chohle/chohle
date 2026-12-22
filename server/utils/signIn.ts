// The last step of every way of signing in: open a session row, seal its
// secret into the cookie, and tell the account owner when the device is new.
import type { H3Event } from 'h3'
import { tryRecordAudit } from './audit'
import { clientAddress } from './clientAddress'
import { sessionUserOf } from './sessionUser'
import { passwordVersion } from './sessionVersion'
import { startSession } from './sessions'
import { sendNewDeviceMail } from './signInMail'
import type { Role } from '~~/shared/permissions'

export async function signIn(
  event: H3Event,
  user: {
    id: number
    username: string
    name: string
    role: Role
    locale: string
    password_hash: string
  }
): Promise<void> {
  const db = useDb()
  const ip = clientAddress(event) || 'unknown'
  const session = startSession(db, user.id, { ip, userAgent: getHeader(event, 'user-agent') })
  db.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").run(user.id)
  tryRecordAudit(db, {
    userId: user.id,
    actor: user.username,
    action: 'auth.login',
    target: session.device,
    ip
  })
  await setUserSession(event, {
    user: sessionUserOf(user),
    pwv: passwordVersion(user.password_hash),
    // Server-side only: never sent to the browser's JavaScript.
    secure: { sid: session.sid }
  })
  if (session.newDevice) {
    // Not awaited: a slow or missing mail server must not hold up signing in.
    void sendNewDeviceMail(db, user, { device: session.device, ip }).catch((err) => {
      console.warn(`[auth] new-device notice not sent: ${(err as Error).message}`)
    })
  }
}
