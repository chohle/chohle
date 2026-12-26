// Which address a request really came from. Directly reached, that is the
// socket peer, and X-Forwarded-For is ignored: anyone can send that header.
// Behind a reverse proxy the peer is the proxy and the client is in the
// header, so the deployment says how many proxies there are (see
// rateLimit.trustedProxyHops). Even then the header is only believed when the
// peer is a private address, and only its right-hand end, which our own proxy
// wrote: anything further left came from the client.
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
 * `hops` is the number of reverse proxies in front of the app: 0 when it is
 * reached directly (the header is ignored), 1 for the bundled Caddy, 2 with a
 * CDN in front of that.
 */
export function resolveClientAddress(
  peer: string | undefined,
  forwardedFor: string | undefined,
  hops = 0
): string {
  const socket = normalise(peer || '')
  if (!socket) return ''
  if (hops < 1 || !forwardedFor || !isPrivateAddress(socket)) return socket
  const chain = forwardedFor.split(',').map(normalise).filter(Boolean)
  const claimed = chain[chain.length - Math.min(hops, chain.length)]
  return claimed && isIP(claimed) ? claimed : socket
}

/**
 * What a limit counts a client under: its address, or for IPv6 the /64 it is
 * in. One line gets a whole /64, so per address every request could come from
 * a fresh one.
 */
export function addressKey(address: string): string {
  if (isIP(address) !== 6) return address
  const [head = '', tail] = address.toLowerCase().split('::')
  const first = head ? head.split(':') : []
  const rest = tail ? tail.split(':') : []
  const zeros = tail === undefined ? 0 : Math.max(0, 8 - first.length - rest.length)
  const groups = [...first, ...Array<string>(zeros).fill('0'), ...rest]
  return `${groups
    .slice(0, 4)
    .map((g) => parseInt(g, 16).toString(16))
    .join(':')}::/64`
}

/** Empty for requests the server makes to itself while rendering a page. */
export function clientAddress(event: H3Event): string {
  const hops = Number(useRuntimeConfig(event).rateLimit?.trustedProxyHops ?? 0)
  return resolveClientAddress(
    event.node.req.socket?.remoteAddress,
    getHeader(event, 'x-forwarded-for'),
    Number.isFinite(hops) ? hops : 0
  )
}
