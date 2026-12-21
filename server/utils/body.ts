import type { H3Event } from 'h3'

/**
 * The JSON body of a write request, which must be an object. A request with no
 * body (or a string, a number...) is refused with a 400 here, so a handler
 * neither crashes on `undefined` nor mistakes "nothing sent" for "clear every
 * field". Malformed JSON keeps the 400 that readBody raises for it.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function readObjectBody<T = any>(event: H3Event): Promise<T> {
  const body = await readBody(event)
  if (!body || typeof body !== 'object') {
    throw createError({ statusCode: 400, statusMessage: 'Request body required' })
  }
  return body as T
}
