// Which address a request really came from. Behind the bundled Caddy the
// socket peer is the proxy, and the client is in X-Forwarded-For. That header
// is only believed when the peer is a private address (a proxy we run), and
// only its right-hand end, which our own proxy wrote: anything further left
// came from the client and can say whatever it likes.
import { isIP } from 'node:net'
import type { H3Event } from 'h3'

function normalise(address: string): string {
  const a = address.trim().toLowerCase()
  return a.startsWith('::ffff:') && isIP(a.slice(7)) === 4 ? a.slice(7) : a
}

/** Loopback, private and link-local ranges: where a reverse proxy we run sits. */
export function isPrivateAddress(address: string): boolean {
  const a = normalise(address)
  if (isIP(a) === 4) {
    const [x, y] = a.split('.').map(Number) as [number, number]
    return (
      x === 10 ||
      x === 127 ||
      (x === 172 && y >= 16 && y <= 31) ||
      (x === 192 && y === 168) ||
      (x === 169 && y === 254)
    )
  }
  if (isIP(a) === 6) return a === '::1' || /^f[cd]/.test(a) || /^fe[89ab]/.test(a)
  return false
}

/**
 * `hops` is the number of reverse proxies in front of the app (1 for the
 * bundled Caddy, 2 with a CDN in front of that, 0 to ignore the header).
 */
export function resolveClientAddress(
  peer: string | undefined,
  forwardedFor: string | undefined,
  hops = 1
): string {
  const socket = normalise(peer || '')
  if (!socket) return ''
  if (hops < 1 || !forwardedFor || !isPrivateAddress(socket)) return socket
  const chain = forwardedFor.split(',').map(normalise).filter(Boolean)
  const claimed = chain[chain.length - Math.min(hops, chain.length)]
  return claimed && isIP(claimed) ? claimed : socket
}

/** Empty for requests the server makes to itself while rendering a page. */
export function clientAddress(event: H3Event): string {
  const hops = Number(useRuntimeConfig(event).rateLimit?.trustedProxyHops ?? 1)
  return resolveClientAddress(
    event.node.req.socket?.remoteAddress,
    getHeader(event, 'x-forwarded-for'),
    Number.isFinite(hops) ? hops : 1
  )
}
