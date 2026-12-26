// Runs before everything else (the file name sorts ahead of 00.demo), so a
// flood is turned away before a demo sandbox is created or a session unsealed.
// Limits are per client address; see server/utils/rateLimit.ts for the rules.
import { Socket } from 'node:net'
import { addressKey, clientAddress } from '~~/server/utils/clientAddress'
import { rateLimiter, rateLimitRuleFor } from '~~/server/utils/rateLimit'

export default defineEventHandler((event) => {
  if (useRuntimeConfig(event).rateLimit?.enabled === false) return
  const rule = rateLimitRuleFor(event.method, event.path || '/')
  if (!rule) return
  // No address: the server calling its own API while rendering a page. The
  // page request that caused it has already been counted. Such a call has no
  // network socket at all; a real connection without an address (closed
  // meanwhile) is still counted, all of them together.
  const client = clientAddress(event)
  if (!client && !(event.node.req.socket instanceof Socket)) return

  const verdict = rateLimiter.hit(client ? addressKey(client) : 'unknown', rule)
  if (verdict.allowed) return
  setHeader(event, 'Retry-After', verdict.retryAfter)
  throw createError({ statusCode: 429, statusMessage: 'Too many requests' })
})
