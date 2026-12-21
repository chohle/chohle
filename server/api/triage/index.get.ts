// Pending inbound-triage queue: synced inbound that didn't thread to any
// project, awaiting a human to assign or dismiss it. Joins in the suggested
// customer/project names so the UI can render the suggestion chip directly.
//
// The list only shows a short preview, so it carries that instead of whole
// messages: `body_text` is the preview, `body_html` is always empty.
interface Row {
  body_html: string
  body_text: string
  [column: string]: unknown
}

export default defineEventHandler(async (event) => {
  await requireUserSession(event)
  const db = useDb()

  const rows = db
    .prepare(
      `SELECT t.id, t.message_id, t.from_address, t.to_address, t.subject,
              substr(t.body_text, 1, 4000) AS body_text,
              CASE WHEN trim(t.body_text) = '' THEN t.body_html ELSE '' END
                AS body_html,
              t.sent_at, t.created_at,
              t.suggested_customer_id, t.suggested_project_id,
              c.name AS suggested_customer_name,
              p.name AS suggested_project_name,
              p.direction AS suggested_project_direction
       FROM inbound_triage t
       LEFT JOIN customers c ON c.id = t.suggested_customer_id
       LEFT JOIN projects p ON p.id = t.suggested_project_id
       WHERE t.status = 'pending'
       ORDER BY t.sent_at DESC, t.id DESC`
    )
    .all() as Row[]

  for (const row of rows) {
    row.body_text = mailPreview(row.body_text, row.body_html)
    row.body_html = ''
  }

  return { rows, count: rows.length }
})
