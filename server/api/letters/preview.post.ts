import { letterPdf, parseLetter } from '~~/server/utils/letter'

// The PDF of what is in the editor right now. Nothing is saved.
export default defineEventHandler(async (event) => {
  await requireUserSession(event)

  const letter = parseLetter(await readObjectBody(event))
  setHeader(event, 'Content-Type', 'application/pdf')
  return letterPdf(useDb(), letter)
})
