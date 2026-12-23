// Hands a letter to ePost (ePost Service AG, Swiss Post), which prints and
// posts it. Their "oneAPI" delivery endpoint: https://developer.epost.ch
//
// Every accepted delivery is billed to the ePost account behind the API key,
// so nothing here retries on its own.

export const POSTAGES = ['A_POST', 'B_POST', 'REGISTERED'] as const
export type Postage = (typeof POSTAGES)[number]

export interface EpostConfig {
  apiKey: string
  baseUrl: string
}

export interface EpostLetter {
  pdf: Buffer
  fileName: string
  title: string
  senderName: string
  /** Our own reference, returned by ePost in its status. */
  reference: string
  /** The address block as printed on the letter, one line per entry. */
  recipient: string
  postage: Postage
  format: 'c5' | 'c4'
  windowSide: 'left' | 'right'
}

type Fetch = typeof fetch

/**
 * The printed address block as the fields ePost franks by. A Swiss-style block
 * ends in "postcode town", with the street above it; anything else is passed
 * as plain lines, which ePost accepts as well.
 */
export function epostAddress(recipient: string): {
  credentials: Record<string, string>
  country: string
} {
  const lines = recipient
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
  let country = 'CH'
  if (lines.length > 1 && /^[A-Za-z]{2}$/.test(lines[lines.length - 1]!)) {
    country = lines.pop()!.toUpperCase()
  }
  const place = /^(\d{4,6})\s+(.+)$/.exec(lines[lines.length - 1] ?? '')
  if (place && lines.length >= 3) {
    const street = lines[lines.length - 2]!
    const names = lines.slice(0, -2)
    return {
      credentials: {
        universalName: names.join(', '),
        street,
        zipCode: place[1]!,
        city: place[2]!
      },
      country
    }
  }
  return {
    credentials: {
      unstructuredAddressLine01: lines[0] ?? '',
      unstructuredAddressLine02: lines[1] ?? '',
      unstructuredAddressLine03: lines.slice(2).join(', ')
    },
    country
  }
}

/** What ePost is told about the letter, beside the PDF itself. */
export function epostMetadata(letter: EpostLetter) {
  const { credentials, country } = epostAddress(letter.recipient)
  return {
    fileMetadata: [
      {
        fileName: letter.fileName,
        // Paper only: never ePost's digital letterbox, SMS or email.
        deliveryChannelPreferences: ['PHYSICAL'],
        documentTitle: letter.title,
        documentTypes: ['message'],
        senderName: letter.senderName,
        senderEndToEndId: letter.reference,
        recipients: [{ senderUserId: letter.reference, unhashedCredentials: credentials }],
        physicalAdditionalInfo: {
          duplex: false,
          shippingCountry: country,
          envelopeSize: letter.format === 'c4' ? 'C4' : 'C5',
          postage: letter.postage,
          windowLocation: letter.windowSide === 'left' ? 'LEFT' : 'RIGHT'
        }
      }
    ]
  }
}

/**
 * ePost looked at the request and said no (a 4xx answer): nothing was accepted,
 * so nothing is billed and the letter may be sent again. Every other failure
 * (no answer, a timeout, a server error) leaves open whether ePost has it.
 */
export class EpostRefused extends Error {}

async function failure(res: Response): Promise<Error> {
  let detail = ''
  try {
    const body = (await res.json()) as { message?: string; code?: string }
    detail = [body.code, body.message].filter(Boolean).join(': ')
  } catch {
    /* no readable body */
  }
  const message = `ePost answered ${res.status}${detail ? ` (${detail.slice(0, 300)})` : ''}`
  return res.status >= 400 && res.status < 500 ? new EpostRefused(message) : new Error(message)
}

/** Submits the letter and returns ePost's delivery id. */
export async function submitToEpost(
  config: EpostConfig,
  letter: EpostLetter,
  fetchImpl: Fetch = fetch
): Promise<string> {
  const form = new FormData()
  form.append(
    'files',
    new Blob([new Uint8Array(letter.pdf)], { type: 'application/pdf' }),
    letter.fileName
  )
  form.append('metadata', JSON.stringify(epostMetadata(letter)))
  const res = await fetchImpl(`${config.baseUrl.replace(/\/+$/, '')}/epost/v2/deliveries`, {
    method: 'POST',
    headers: { 'X-API-KEY': config.apiKey, Accept: 'application/json' },
    body: form,
    signal: AbortSignal.timeout(60_000)
  })
  if (!res.ok) throw await failure(res)
  const { id } = (await res.json()) as { id?: string }
  if (!id) throw new Error('ePost accepted the letter without returning a delivery id')
  return String(id)
}

/**
 * What ePost would charge for the letter on paper, in francs, or null when it
 * gives no price. Nothing is sent: this is ePost's preview, which answers a
 * moment later, so the result is asked for a few times.
 */
export async function epostPrice(
  config: EpostConfig,
  letter: EpostLetter,
  fetchImpl: Fetch = fetch,
  wait: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms))
): Promise<number | null> {
  const base = config.baseUrl.replace(/\/+$/, '')
  const headers = { 'X-API-KEY': config.apiKey, Accept: 'application/json' }
  const form = new FormData()
  form.append(
    'files',
    new Blob([new Uint8Array(letter.pdf)], { type: 'application/pdf' }),
    letter.fileName
  )
  form.append('metadata', JSON.stringify(epostMetadata(letter)))
  const created = await fetchImpl(`${base}/epost/preview/delivery-prices`, {
    method: 'POST',
    headers,
    body: form,
    signal: AbortSignal.timeout(60_000)
  })
  if (!created.ok) throw await failure(created)
  const { id } = (await created.json()) as { id?: string }
  if (!id) return null

  for (let attempt = 0; attempt < 8; attempt++) {
    await wait(attempt === 0 ? 300 : 1000)
    const res = await fetchImpl(
      `${base}/epost/preview/delivery-prices/${encodeURIComponent(id)}/status`,
      { headers, signal: AbortSignal.timeout(30_000) }
    )
    if (!res.ok) throw await failure(res)
    const body = (await res.json()) as {
      status?: string
      pricePreview?: Array<{
        potentialPrices?: Array<{ channel?: string; price?: number; errorMessage?: string }>
      }>
    }
    if (body.status === 'PROCESSING') continue
    if (body.status !== 'FINISHED') return null
    const paper = body.pricePreview?.[0]?.potentialPrices?.find((p) => p.channel === 'PHYSICAL')
    return typeof paper?.price === 'number' && Number.isFinite(paper.price) ? paper.price : null
  }
  return null
}

export interface EpostStatus {
  status: string
  error: string
  tracking: string
}

/** Where a delivery stands: CREATED, PROCESSING, DELIVERED, DELIVERED_WITH_ERROR or ERROR. */
export async function epostStatus(
  config: EpostConfig,
  deliveryId: string,
  fetchImpl: Fetch = fetch
): Promise<EpostStatus> {
  const res = await fetchImpl(
    `${config.baseUrl.replace(/\/+$/, '')}/epost/v2/deliveries/${encodeURIComponent(deliveryId)}/status`,
    {
      headers: { 'X-API-KEY': config.apiKey, Accept: 'application/json' },
      signal: AbortSignal.timeout(30_000)
    }
  )
  if (!res.ok) throw await failure(res)
  const body = (await res.json()) as {
    status?: string
    document?: {
      failedDocument?: Array<{
        errorCode?: string
        errorMessage?: string
        detail?: Array<{ errorCode?: string; errorMessage?: string }>
      }>
      deliveredDocument?: Array<{ detail?: Array<{ trackingNumber?: string }> }>
    }
  }
  const failed = body.document?.failedDocument?.[0]
  const reason = failed?.detail?.[0] ?? failed
  return {
    status: String(body.status ?? ''),
    error: [reason?.errorCode, reason?.errorMessage].filter(Boolean).join(': ').slice(0, 300),
    tracking: body.document?.deliveredDocument?.[0]?.detail?.[0]?.trackingNumber ?? ''
  }
}

/** The configured ePost access, or null when sending by post is switched off. */
export function epostConfig(): EpostConfig | null {
  const config = useRuntimeConfig()
  const { apiKey, baseUrl } = config.epost as EpostConfig
  if (!apiKey || config.public.demo) return null
  return { apiKey, baseUrl }
}
