// Undo a confirmation or an ignore: the transaction returns to the review
// queue, and an invoice it had marked paid is open again.

import { ReconcileError, reopenTransaction } from '~~/server/utils/reconcile'

export default defineEventHandler(async (event) => {
  await requireUserSession(event)

  const id = requireIdParam(event)

  try {
    return { ok: true, ...reopenTransaction(useDb(), id) }
  } catch (err) {
    if (err instanceof ReconcileError) {
      throw createError({ statusCode: err.statusCode, statusMessage: err.message })
    }
    throw err
  }
})
