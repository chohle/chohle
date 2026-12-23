import { describe, expect, it } from 'vitest'
import {
  EpostRefused,
  epostAddress,
  epostMetadata,
  epostPrice,
  epostStatus,
  submitToEpost
} from '../server/utils/epost'

const config = { apiKey: 'key-123', baseUrl: 'https://epost.test/' }
const letter = {
  pdf: Buffer.from('%PDF-1.7 test'),
  fileName: 'letter-7.pdf',
  title: 'Kündigung',
  senderName: 'chohle GmbH',
  reference: 'letter-7',
  recipient: 'Café Zentral GmbH\nSandra Bucher\nHirschmattstrasse 3\n6003 Luzern',
  postage: 'A_POST',
  format: 'c5',
  windowSide: 'right'
} as const

describe('epostAddress', () => {
  it('reads a Swiss address block into fields', () => {
    expect(epostAddress(letter.recipient)).toEqual({
      credentials: {
        universalName: 'Café Zentral GmbH, Sandra Bucher',
        street: 'Hirschmattstrasse 3',
        zipCode: '6003',
        city: 'Luzern'
      },
      country: 'CH'
    })
  })

  it('takes the country from a last line of two letters', () => {
    const a = epostAddress('Anna Muster\nHauptstrasse 5\n10115 Berlin\nDE')
    expect(a.country).toBe('DE')
    expect(a.credentials.zipCode).toBe('10115')
  })

  it('passes an address it cannot read as plain lines', () => {
    expect(epostAddress('Anna Muster\nPostfach\nVaduz').credentials).toEqual({
      unstructuredAddressLine01: 'Anna Muster',
      unstructuredAddressLine02: 'Postfach',
      unstructuredAddressLine03: 'Vaduz'
    })
  })
})

describe('epostMetadata', () => {
  it('asks for paper only, with the envelope and postage of the letter', () => {
    const file = epostMetadata({ ...letter, format: 'c4', windowSide: 'left', postage: 'B_POST' })
      .fileMetadata[0]!
    expect(file.deliveryChannelPreferences).toEqual(['PHYSICAL'])
    expect(file.physicalAdditionalInfo).toEqual({
      duplex: false,
      shippingCountry: 'CH',
      envelopeSize: 'C4',
      postage: 'B_POST',
      windowLocation: 'LEFT'
    })
  })
})

describe('submitToEpost', () => {
  it('posts the PDF and the metadata with the API key and returns the delivery id', async () => {
    let seen: { url: string; init: RequestInit } | undefined
    const id = await submitToEpost(config, letter, (async (url: string, init: RequestInit) => {
      seen = { url, init }
      return new Response(JSON.stringify({ id: 'del-1' }), { status: 201 })
    }) as unknown as typeof fetch)
    expect(id).toBe('del-1')
    expect(seen!.url).toBe('https://epost.test/epost/v2/deliveries')
    expect((seen!.init.headers as Record<string, string>)['X-API-KEY']).toBe('key-123')
    const form = seen!.init.body as FormData
    expect((form.get('files') as File).name).toBe('letter-7.pdf')
    expect(JSON.parse(form.get('metadata') as string).fileMetadata[0].senderEndToEndId).toBe(
      'letter-7'
    )
  })

  it('fails with what ePost answered, and without the key', async () => {
    const refuse = (async () =>
      new Response(JSON.stringify({ code: 'INVALID', message: 'Data invalid' }), {
        status: 400
      })) as unknown as typeof fetch
    const error = await submitToEpost(config, letter, refuse).catch((e: Error) => e)
    expect((error as Error).message).toBe('ePost answered 400 (INVALID: Data invalid)')
    expect((error as Error).message).not.toContain('key-123')
    expect(error).toBeInstanceOf(EpostRefused)
  })

  it('does not call a server error or a lost connection a refusal', async () => {
    const down = (async () => new Response('', { status: 503 })) as unknown as typeof fetch
    const lost = (async () => {
      throw new TypeError('fetch failed')
    }) as unknown as typeof fetch
    for (const impl of [down, lost]) {
      const error = await submitToEpost(config, letter, impl).catch((e: Error) => e)
      expect(error).toBeInstanceOf(Error)
      expect(error).not.toBeInstanceOf(EpostRefused)
    }
  })

  it('does not take an answer without an id for a sent letter', async () => {
    const empty = (async () => new Response('{}', { status: 201 })) as unknown as typeof fetch
    await expect(submitToEpost(config, letter, empty)).rejects.toThrow('delivery id')
  })
})

describe('epostStatus', () => {
  it('reads the status, the reason of a failure and a tracking number', async () => {
    const answer = (body: unknown) =>
      (async () => new Response(JSON.stringify(body), { status: 200 })) as unknown as typeof fetch
    expect(
      await epostStatus(
        config,
        'del-1',
        answer({
          status: 'ERROR',
          document: {
            failedDocument: [{ detail: [{ errorCode: 'ADDRESS', errorMessage: 'bad' }] }]
          }
        })
      )
    ).toEqual({ status: 'ERROR', error: 'ADDRESS: bad', tracking: '' })
    expect(
      await epostStatus(
        config,
        'del-1',
        answer({
          status: 'DELIVERED',
          document: { deliveredDocument: [{ detail: [{ trackingNumber: '98.00.1' }] }] }
        })
      )
    ).toEqual({ status: 'DELIVERED', error: '', tracking: '98.00.1' })
  })
})

describe('epostPrice', () => {
  const answers = (...bodies: unknown[]) => {
    const calls: string[] = []
    const impl = (async (url: string) => {
      calls.push(url)
      return new Response(JSON.stringify(bodies[Math.min(calls.length - 1, bodies.length - 1)]), {
        status: 200
      })
    }) as unknown as typeof fetch
    return { impl, calls }
  }
  const noWait = async () => {}

  it('asks for a preview, waits for it and returns the price on paper', async () => {
    const { impl, calls } = answers(
      { id: 'prev-1' },
      { status: 'PROCESSING' },
      {
        status: 'FINISHED',
        pricePreview: [
          {
            potentialPrices: [
              { channel: 'DIGITAL', price: 0.4 },
              { channel: 'PHYSICAL', price: 1.75 }
            ]
          }
        ]
      }
    )
    expect(await epostPrice(config, letter, impl, noWait)).toBe(1.75)
    expect(calls).toEqual([
      'https://epost.test/epost/preview/delivery-prices',
      'https://epost.test/epost/preview/delivery-prices/prev-1/status',
      'https://epost.test/epost/preview/delivery-prices/prev-1/status'
    ])
  })

  it('gives no price when the preview fails or names none', async () => {
    expect(
      await epostPrice(config, letter, answers({ id: 'p' }, { status: 'ERROR' }).impl, noWait)
    ).toBeNull()
    expect(
      await epostPrice(
        config,
        letter,
        answers({ id: 'p' }, { status: 'FINISHED', pricePreview: [{ potentialPrices: [] }] }).impl,
        noWait
      )
    ).toBeNull()
  })

  it('stops asking after a while', async () => {
    const { impl, calls } = answers({ id: 'p' }, { status: 'PROCESSING' })
    expect(await epostPrice(config, letter, impl, noWait)).toBeNull()
    expect(calls).toHaveLength(9)
  })
})
