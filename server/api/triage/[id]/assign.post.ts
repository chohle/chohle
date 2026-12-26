// Assign a triage item to a project. Moves that one message into
// project_emails, then tombstones the triage row as 'assigned'. Other pending
// mail with the same sender and subject stays where it is: the From header is
// whatever the sender wrote, so each message is filed by a person who saw it.
// The stored text goes with the tombstone; the row only has to keep the
// Message-ID, so that the next sync does not bring the message back.

interface Body {
  project_id?: number
}

interface TriageRow {
  id: number
  message_id: string | null
  from_address: string | null
  to_address: string | null
  subject: string
  body_html: string
  body_text: string
  sent_at: string | null
}

export default defineEventHandler(async (event) => {
  await requireUserSession(event)
  const id = requireIdParam(event)

  const body = await readObjectBody<Body>(event)
  const projectId = Number(body.project_id)
  if (!Number.isFinite(projectId)) {
    throw createError({ statusCode: 400, statusMessage: 'project_id required' })
  }

  const db = useDb()
  const project = db.prepare(`SELECT id FROM projects WHERE id = ?`).get(projectId)
  if (!project) {
    throw createError({ statusCode: 404, statusMessage: 'project not found' })
  }

  const cols = `id, message_id, from_address, to_address, subject, body_html, body_text, sent_at`
  const row = db
    .prepare(`SELECT ${cols} FROM inbound_triage WHERE id = ? AND status = 'pending'`)
    .get(id) as TriageRow | undefined
  if (!row) {
    throw createError({
      statusCode: 404,
      statusMessage: 'triage item not found or already handled'
    })
  }

  const insert = db.prepare(
    `INSERT OR IGNORE INTO project_emails (project_id, direction, from_address, to_address,
                                 subject, body_html, body_text, sent_at, message_id)
     VALUES (?, 'inbound', ?, ?, ?, ?, ?, ?, ?)`
  )
  const markAssigned = db.prepare(
    `UPDATE inbound_triage SET status = 'assigned', body_html = '', body_text = '' WHERE id = ?`
  )

  const assign = db.transaction((items: TriageRow[]) => {
    let moved = 0
    for (const it of items) {
      const sentAt = it.sent_at ?? new Date().toISOString().replace('T', ' ').slice(0, 19)
      const copied = insert.run(
        projectId,
        it.from_address,
        it.to_address,
        it.subject,
        it.body_html,
        it.body_text,
        sentAt,
        it.message_id
      ).changes
      // Its Message-ID is already on a mail of some project (a sender can
      // reuse one). Nothing was copied, so the text here is the only copy.
      if (copied === 0) {
        throw createError({
          statusCode: 409,
          statusMessage: 'A mail with this Message-ID is already filed. Dismiss this one instead.'
        })
      }
      markAssigned.run(it.id)
      moved += 1
    }
    return moved
  })

  const moved = assign([row])
  return { project_id: projectId, moved }
})
