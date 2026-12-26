// Create a new (empty) conversation; returns its id.
import { assertAssistantEnabled } from '~~/server/utils/assistant/llm'

export default defineEventHandler(async (event) => {
  const me = await requireUser(event)
  assertAssistantEnabled()
  const info = useDb()
    .prepare("INSERT INTO assistant_conversations (title, turns, user_id) VALUES ('', '[]', ?)")
    .run(me.id)
  return { id: Number(info.lastInsertRowid) }
})
