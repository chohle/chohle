import { parseLetterTemplate } from '~~/server/utils/letter'

export default defineEventHandler(async (event) => {
  await requireUserSession(event)

  const t = parseLetterTemplate(await readObjectBody(event))
  const { lastInsertRowid } = useDb()
    .prepare('INSERT INTO letter_templates (name, subject, body, closing) VALUES (?, ?, ?, ?)')
    .run(t.name, t.subject, t.body, t.closing)
  return { id: lastInsertRowid }
})
