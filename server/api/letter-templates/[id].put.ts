import { parseLetterTemplate } from '~~/server/utils/letter'

export default defineEventHandler(async (event) => {
  // A member may save a template, not change or remove the shared ones.
  await requireAdmin(event)

  const id = requireIdParam(event)
  const t = parseLetterTemplate(await readObjectBody(event))
  const { changes } = useDb()
    .prepare(
      'UPDATE letter_templates SET name = ?, subject = ?, body = ?, closing = ? WHERE id = ?'
    )
    .run(t.name, t.subject, t.body, t.closing, id)
  if (changes === 0) throw createError({ statusCode: 404, statusMessage: 'Not found' })
  return { ok: true }
})
