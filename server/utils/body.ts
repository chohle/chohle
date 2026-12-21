import type { H3Event } from 'h3'

/**
 * The JSON body as an object. A request with no body, or with something that
 * is not an object, yields `{}`: handlers then fail their own field checks
 * with a 400 instead of crashing on `undefined` with a 500.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function readObjectBody<T = any>(event: H3Event): Promise<T> {
  const body = await readBody(event).catch(() => undefined)
  return (body && typeof body === 'object' ? body : {}) as T
}
