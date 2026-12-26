import { parseLetter, requireEditableDraft } from '~~/server/utils/letter'

export default defineEventHandler(async (event) => {
  await requireUserSession(event)

  const id = requireIdParam(event)
  const l = parseLetter(await readObjectBody(event))
  const db = useDb()
  await requireEditableDraft(event, db, id)
  db.prepare(
    `UPDATE letters SET recipient = ?, language = ?, format = ?, window_side = ?, letter_date = ?,
            subject = ?, body = ?, closing = ?, signature = ?
     WHERE id = ?`
  ).run(
    l.recipient,
    l.language,
    l.format,
    l.windowSide,
    l.date,
    l.subject,
    l.body,
    l.closing,
    l.signature ? 1 : 0,
    id
  )
  return { ok: true }
})
