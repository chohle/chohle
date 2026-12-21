// Smoke test of the production build: boots .output the way the image does and
// drives the paths unit tests cannot see, because they only break in the
// bundled server (a missing auto-import took down every invoice PDF once).
// Runs in demo mode, which brings its own seeded data and swallows the mail.
//
//   yarn build && node scripts/smoke.mjs
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const port = Number(process.env.SMOKE_PORT) || 3987
const base = `http://127.0.0.1:${port}`
const data = mkdtempSync(join(tmpdir(), 'chohle-smoke-'))

const server = spawn(process.execPath, ['.output/server/index.mjs'], {
  env: {
    ...process.env,
    NODE_ENV: 'production',
    HOST: '127.0.0.1',
    PORT: String(port),
    CHOHLE_DEMO: 'true',
    DEMO_DATA_PATH: data,
    NUXT_SITE_URL: base,
    NUXT_APP_SECRET: 'smoke-test-session-secret-0123456789abcdef',
    CHOHLE_SECRET: 'smoke-test-data-secret-0123456789abcdef'
  },
  stdio: ['ignore', 'pipe', 'pipe']
})
let log = ''
server.stdout.on('data', (d) => (log += d))
server.stderr.on('data', (d) => (log += d))

const cookies = new Map()
async function call(path, { method = 'GET', body, timeoutMs = 30_000 } = {}) {
  const res = await fetch(base + path, {
    method,
    redirect: 'manual',
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      origin: base,
      'accept-language': 'en',
      cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join('; '),
      ...(body ? { 'content-type': 'application/json' } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  })
  for (const c of res.headers.getSetCookie()) {
    const [pair] = c.split(';')
    const eq = pair.indexOf('=')
    cookies.set(pair.slice(0, eq), pair.slice(eq + 1))
  }
  return res
}

const failures = []
async function check(name, fn) {
  try {
    await fn()
    console.log(`ok    ${name}`)
  } catch (err) {
    failures.push(name)
    console.log(`FAIL  ${name}: ${err.message}`)
  }
}
async function expectOk(path, opts) {
  const res = await call(path, opts)
  if (res.status !== 200) {
    throw new Error(`${opts?.method ?? 'GET'} ${path} -> ${res.status} ${await res.text()}`)
  }
  return res
}
const list = (json) => (Array.isArray(json) ? json : (json.rows ?? json.items ?? []))

async function waitUntilUp() {
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error('server exited during startup')
    try {
      // Never wait on one probe past the deadline, even if the server accepts
      // the connection and then says nothing.
      await call('/api/sender', { timeoutMs: Math.max(500, deadline - Date.now()) })
      return
    } catch {
      await new Promise((r) => setTimeout(r, 500))
    }
  }
  throw new Error('server did not come up within 30 s')
}

try {
  await waitUntilUp()

  for (const page of ['/', '/invoices', '/quotes', '/expenses', '/customers', '/banking']) {
    await check(`page ${page}`, async () => {
      const html = await (await expectOk(page)).text()
      if (!html.includes('</html>')) throw new Error('no HTML document')
    })
  }

  const mail = { subject: 'Smoke test', message: '<p>Smoke test</p>' }

  await check('invoice PDF is built and sent', async () => {
    const invoices = list(await (await expectOk('/api/invoices')).json())
    const open = invoices.find((i) => i.status !== 'paid')
    if (!open) throw new Error('demo data has no unpaid invoice')
    await expectOk(`/api/invoices/${open.id}/qrbill`)
    await expectOk(`/api/invoices/${open.id}/send`, { method: 'POST', body: mail })
  })

  await check('quote PDF is built and sent', async () => {
    const quotes = list(await (await expectOk('/api/quotes')).json())
    if (!quotes.length) throw new Error('demo data has no quote')
    await expectOk(`/api/quotes/${quotes[0].id}/send`, { method: 'POST', body: mail })
  })

  await check('tax export is built', async () => {
    await expectOk(`/api/tax-export/${new Date().getFullYear()}`)
  })

  await check('a write from another site is refused', async () => {
    const res = await fetch(base + '/api/customers', {
      method: 'POST',
      headers: {
        origin: 'https://attacker.example',
        'content-type': 'application/json',
        cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join('; ')
      },
      body: '{}'
    })
    if (res.status !== 403) throw new Error(`expected 403, got ${res.status}`)
  })
} catch (err) {
  failures.push('startup')
  console.log(`FAIL  ${err.message}`)
} finally {
  server.kill()
  rmSync(data, { recursive: true, force: true })
}

if (failures.length) {
  console.log('\n--- server log ---\n' + log.slice(-4000))
  process.exit(1)
}
console.log('\nsmoke test passed')
