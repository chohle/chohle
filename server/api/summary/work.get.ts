// The member's start page: documents that wait for someone, and their own.
import { workSummary } from '~~/server/utils/workSummary'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  return workSummary(useDb(), user.id, new Date().toISOString().slice(0, 10))
})
