// Key rotation pass. Runs while CHOHLE_SECRET_PREVIOUS is set, or once after
// an update that changed the storage format: every stored secret still
// encrypted with a previous key or in an older format is rewritten with the
// current CHOHLE_SECRET. Other boots never touch the secrets. Runs after the
// migrations (00) and before the mail (03) and bank (04) sync workers.
import { hasPreviousSecret, secretConfigError } from '~~/server/utils/secrets'
import { hasOutdatedSecrets, rotateStoredSecrets } from '~~/server/utils/secretRotation'

export default defineNitroPlugin(() => {
  if (isDemo()) return
  const rotating = hasPreviousSecret()
  if (!rotating && !hasOutdatedSecrets(useDb())) return
  const problem = secretConfigError()
  if (problem) {
    console.error(`[secrets] stored secrets cannot be re-encrypted: ${problem}`)
    return
  }

  const { checked, rotated, failed } = rotateStoredSecrets(useDb())
  console.log(`[secrets] key rotation: re-encrypted ${rotated} of ${checked} stored secret(s)`)
  if (failed) {
    console.error(
      `[secrets] ${failed} stored secret(s) match neither CHOHLE_SECRET nor CHOHLE_SECRET_PREVIOUS. Reconnect the affected mailboxes or bank connections.`
    )
  } else if (rotating) {
    console.log(
      '[secrets] every stored secret now uses the current CHOHLE_SECRET, you can remove CHOHLE_SECRET_PREVIOUS'
    )
  }
})
