import { boardStages, type BoardStage, type Direction } from '~~/shared/utils/projectStages'
// Only board columns can be reordered; active and completed are not columns.
type Stage = BoardStage

interface Body {
  direction: Direction
  // ordered list of project IDs in each stage, per the new client-side state
  stages: Partial<Record<Stage, number[]>>
}

export default defineEventHandler(async (event) => {
  await requireUserSession(event)
  const body = await readObjectBody<Body>(event)
  if (!body?.stages) {
    throw createError({ statusCode: 400, statusMessage: 'stages required' })
  }
  const direction: Direction = body.direction === 'procurement' ? 'procurement' : 'sales'
  requireDirectionAccess(event, direction)
  const allowed = new Set<string>(boardStages(direction))

  const db = useDb()
  // Direction is checked at the row level so a stale or hostile client
  // can't sneak a sales project into a procurement column (and vice versa).
  const update = db.prepare(
    `UPDATE projects SET stage = ?, position = ?, updated_at = datetime('now')
     WHERE id = ? AND direction = ?`
  )
  db.transaction(() => {
    for (const stage of Object.keys(body.stages) as Stage[]) {
      if (!allowed.has(stage)) continue
      const ids = body.stages[stage]
      if (!ids) continue
      ids.forEach((id, position) => update.run(stage, position, id, direction))
    }
  })()

  return { ok: true }
})
