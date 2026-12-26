import { deleteLetter, requireEditableDraft, requireLetter } from '~~/server/utils/letter'

// A draft goes as before. A finished letter is the record of what was sent:
// only an admin deletes one, and not one that ePost has.
export default defineEventHandler(async (event) => {
  await requireUserSession(event)

  const id = requireIdParam(event)
  const db = useDb()
  const letter = requireLetter(db, id)
  if (letter.status === 'draft') await requireEditableDraft(event, db, id)
  else await requireAdmin(event)
  return { ok: true, ...deleteLetter(db, letter) }
})
