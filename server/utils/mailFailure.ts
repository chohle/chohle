// Turns a failed SMTP send into an answer the owner can act on. Without this a
// wrong host name or password surfaced as a bare "Server Error".
import { createError } from 'h3'

const REASONS: Record<string, string> = {
  EDNS: 'the mail server name could not be found. Check NUXT_SMTP_HOST',
  ENOTFOUND: 'the mail server name could not be found. Check NUXT_SMTP_HOST',
  ECONNECTION: 'the mail server could not be reached. Check NUXT_SMTP_HOST and NUXT_SMTP_PORT',
  ECONNREFUSED: 'the mail server refused the connection. Check NUXT_SMTP_PORT',
  ETIMEDOUT: 'the mail server did not answer in time',
  ESOCKET: 'the connection to the mail server failed',
  ETLS: 'a secure connection to the mail server could not be set up',
  EAUTH: 'the mail server rejected the login. Check NUXT_SMTP_USER and NUXT_SMTP_PASS',
  EENVELOPE: 'the mail server rejected the sender or the recipient address',
  EMESSAGE: 'the mail server rejected the message'
}

/** The error to throw for a failed send: 502 with a readable reason. */
export function mailFailure(err: unknown) {
  const e = err as { code?: string; message?: string; statusCode?: number }
  // Already an answer of ours (the From-domain guard explains itself).
  const reason =
    (e?.code && REASONS[e.code]) ||
    (e?.message?.startsWith('Refusing to send') ? e.message : 'the mail server reported an error')
  return createError({
    statusCode: 502,
    statusMessage: reason.startsWith('Refusing') ? reason : `Email not sent: ${reason}.`,
    cause: err
  })
}
