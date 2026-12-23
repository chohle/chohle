import { requireDraft } from '~~/server/utils/letter'

// Only a draft: a finished letter is the record of what was sent.
export default defineEventHandler(async (event) => {
  await requireUserSession(event)

  const id = requireIdParam(event)
  const db = useDb()
  // A reminder is dunning, which is the admin's.
  if (requireDraft(db, id).reminder_level) await requireAdmin(event)
  db.prepare('DELETE FROM letters WHERE id = ?').run(id)
  return { ok: true }
})
