// List saved assistant conversations, most recently updated first.
import { assertAssistantEnabled } from '~~/server/utils/assistant/llm'

export default defineEventHandler(async (event) => {
  const me = await requireUser(event)
  assertAssistantEnabled()
  return {
    conversations: useDb()
      .prepare(
        `SELECT id, title, updated_at FROM assistant_conversations
         WHERE user_id = ? OR user_id IS NULL
         ORDER BY updated_at DESC, id DESC`
      )
      .all(me.id)
  }
})
