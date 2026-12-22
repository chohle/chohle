// The member's start page: documents that wait for someone, and their own.
import { businessDay } from '~~/server/utils/businessDay'
import { workSummary } from '~~/server/utils/workSummary'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  return workSummary(useDb(), user.id, businessDay())
})
