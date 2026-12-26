// Guard for hosts the owner types in and the server then dials (IMAP). It
// keeps such a setting from being aimed at the server's own network: loopback,
// private ranges, the cloud metadata address. The check and the connection use
// the same resolved address, so a name that answers differently a moment later
// cannot slip past it. Self-hosters with a mail server on their LAN or Docker
// network opt out with IMAP_ALLOW_PRIVATE_HOSTS=1.
import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'

function isBlockedV4(ip: string): boolean {
  const p = ip.split('.').map(Number)
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true
  const [a = 0, b = 0, c = 0] = p
  if (a === 0 || a === 127) return true // "this" network / loopback
  if (a === 10) return true // private
  if (a === 100 && b >= 64 && b <= 127) return true // carrier-grade NAT
  if (a === 169 && b === 254) return true // link-local, cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true // private
  if (a === 192 && b === 0 && c === 0) return true // protocol assignments
  if (a === 192 && b === 168) return true // private
  if (a === 198 && (b === 18 || b === 19)) return true // benchmarking
  if (a >= 224) return true // multicast, reserved, broadcast
  return false
}

// The eight 16-bit groups of an IPv6 address, or null if it is not one.
function v6Groups(ip: string): number[] | null {
  let text = ip.split('%')[0]!
  // A dotted IPv4 tail (::ffff:10.0.0.1) is two groups.
  const tail = text.match(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/)
  if (tail) {
    const [x, y, z, w] = tail.slice(1).map(Number) as [number, number, number, number]
    text =
      text.slice(0, tail.index) + ((x << 8) | y).toString(16) + ':' + ((z << 8) | w).toString(16)
  }
  const halves = text.split('::')
  if (halves.length > 2) return null
  const head = halves[0] ? halves[0].split(':') : []
  const rest = halves.length === 2 && halves[1] ? halves[1].split(':') : []
  const fill = halves.length === 2 ? 8 - head.length - rest.length : 0
  if (fill < 0) return null
  const groups = [...head, ...Array<string>(fill).fill('0'), ...rest].map((g) => parseInt(g, 16))
  return groups.length === 8 && groups.every((g) => g >= 0 && g <= 0xffff) ? groups : null
}

function embeddedV4(hi: number, lo: number): string {
  return `${hi >> 8}.${hi & 0xff}.${lo >> 8}.${lo & 0xff}`
}

export function isBlockedAddress(ip: string): boolean {
  if (isIP(ip) === 4) return isBlockedV4(ip)
  if (isIP(ip) !== 6) return true
  const g = v6Groups(ip.toLowerCase())
  if (!g) return true
  const [g0 = 0, g1 = 0, g2 = 0, g3 = 0, g4 = 0, g5 = 0, g6 = 0, g7 = 0] = g
  if (g.slice(0, 5).every((x) => x === 0)) {
    if (g5 === 0xffff) return isBlockedV4(embeddedV4(g6, g7)) // IPv4-mapped
    if (g5 === 0) return true // ::, ::1 and the retired IPv4-compatible form
  }
  if (g0 === 0x64 && g1 === 0xff9b && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) {
    return isBlockedV4(embeddedV4(g6, g7)) // NAT64
  }
  if (g0 === 0x2002) return isBlockedV4(embeddedV4(g1, g2)) // 6to4
  if (g0 === 0x2001 && g1 === 0) return true // Teredo, a tunnel to an IPv4 host
  // Public addresses are all in 2000::/3. Everything else is local in some
  // way: unique-local, link-local, site-local, multicast, local-use NAT64.
  return (g0 & 0xe000) !== 0x2000
}

function privateHostsAllowed(): boolean {
  const v = process.env.IMAP_ALLOW_PRIVATE_HOSTS
  return v === '1' || v === 'true'
}

export class BlockedHostError extends Error {}

/**
 * Resolve `host` and return the address to connect to. Throws
 * BlockedHostError when it does not resolve or any of its addresses is
 * internal. With the opt-out set the host is returned as given.
 */
export async function resolveConnectableHost(host: string): Promise<string> {
  if (privateHostsAllowed()) return host
  const addrs = isIP(host)
    ? [{ address: host }]
    : await lookup(host, { all: true }).catch(() => [] as { address: string }[])
  if (addrs.length === 0) throw new BlockedHostError(`Could not resolve IMAP host: ${host}`)
  if (addrs.some((a) => isBlockedAddress(a.address))) {
    throw new BlockedHostError(
      'IMAP host resolves to a private or loopback address. Set IMAP_ALLOW_PRIVATE_HOSTS=1 to allow a local/LAN mail server.'
    )
  }
  return addrs[0]!.address
}
