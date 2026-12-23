import { parseLetter, requireDraft } from '~~/server/utils/letter'

export default defineEventHandler(async (event) => {
  await requireUserSession(event)

  const id = requireIdParam(event)
  const l = parseLetter(await readObjectBody(event))
  const db = useDb()
  // A reminder is dunning, which is the admin's.
  if (requireDraft(db, id).reminder_level) await requireAdmin(event)
  db.prepare(
    `UPDATE letters SET recipient = ?, language = ?, format = ?, window_side = ?, letter_date = ?,
            subject = ?, body = ?, closing = ?
     WHERE id = ?`
  ).run(l.recipient, l.language, l.format, l.windowSide, l.date, l.subject, l.body, l.closing, id)
  return { ok: true }
})
