import { startReminderLetter } from '~~/server/utils/reminders'

// Starts the next reminder of an invoice as a letter instead of an email, for a
// customer without an address or one who should get paper. Only a draft: the
// reminder counts as sent when the letter is finished.
export default defineEventHandler(async (event) => {
  const user = await requireAdmin(event)

  const id = requireIdParam(event)
  return { id: startReminderLetter(useDb(), id, user.id) }
})
