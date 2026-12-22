// Thin shell around convertQuoteToInvoice. The conversion rules
// (already-converted / declined / no-project) live in the helper so
// vitest can assert them without booting Nitro.

import { QuoteConvertError, convertQuoteToInvoice } from '~~/server/utils/quotes'
import { stampCreator } from '~~/server/utils/audit'
import { requestUser } from '~~/server/utils/sessionUser'

export default defineEventHandler(async (event) => {
  await requireUserSession(event)

  const id = requireIdParam(event)

  try {
    const db = useDb()
    const result = db.transaction(() => {
      const converted = convertQuoteToInvoice(db, id)
      stampCreator(db, 'invoices', converted.invoiceId, requestUser(event)?.id)
      return converted
    })()
    return { ok: true, ...result }
  } catch (err) {
    if (err instanceof QuoteConvertError) {
      throw createError({ statusCode: err.statusCode, statusMessage: err.message })
    }
    throw err
  }
})
