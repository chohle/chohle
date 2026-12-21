// Executes the actions the user approved in the chat. It re-validates
// everything and never deletes. Each call writes one audit row recording
// exactly what was approved and the resulting ids.
import { assertAssistantEnabled } from '~~/server/utils/assistant/llm'
import { commitWithAudit } from '~~/server/utils/assistant/audit'
import type { ProposedAction } from '~~/server/utils/assistant/commit'

export default defineEventHandler(async (event) => {
  const session = await requireUserSession(event)
  assertAssistantEnabled()

  const body = await readObjectBody<{ actions?: ProposedAction[]; prompt?: string }>(event)
  const actions = Array.isArray(body?.actions) ? body!.actions : []
  if (actions.length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'No actions to commit' })
  }

  const username = (session.user as { username?: string })?.username ?? null
  const hadPrompt = typeof body?.prompt === 'string' && body.prompt.trim().length > 0
  return commitWithAudit(useDb(), actions, username, hadPrompt)
})
