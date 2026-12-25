import { requireEditableDraft } from '~~/server/utils/letter'

// Only a draft: a finished letter is the record of what was sent.
export default defineEventHandler(async (event) => {
  await requireUserSession(event)

  const id = requireIdParam(event)
  const db = useDb()
  await requireEditableDraft(event, db, id)
  db.prepare('DELETE FROM letters WHERE id = ?').run(id)
  return { ok: true }
})
