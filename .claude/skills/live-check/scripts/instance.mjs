// Starts and stops a throwaway chohle instance for the live-check skill:
// the production build, a temporary data folder with demo data, a free port.
//
//   node instance.mjs up [--demo]   prints {url, username, password, dir, pid}
//   node instance.mjs down <dir>    stops it and deletes the folder
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const entry = join(root, '.output/server/index.mjs')
const USERNAME = 'owner'
const PASSWORD = 'live-check-pass-1'

function freePort() {
  return new Promise((done, fail) => {
    const probe = createServer()
    probe.once('error', fail)
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address()
      probe.close(() => done(port))
    })
  })
}

function start(dir, port, demo) {
  const url = `http://127.0.0.1:${port}`
  const log = openSync(join(dir, 'server.log'), 'a')
  const child = spawn(process.execPath, [entry], {
    cwd: root,
    detached: true,
    stdio: ['ignore', log, log],
    env: {
      ...process.env,
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: String(port),
      NUXT_SITE_URL: url,
      NUXT_APP_SECRET: 'live-check-session-secret-0123456789abcdef',
      CHOHLE_SECRET: 'live-check-data-secret-0123456789abcdef',
      NUXT_ADMIN_USERNAME: USERNAME,
      NUXT_ADMIN_PASSWORD: PASSWORD,
      DATABASE_PATH: join(dir, 'chohle.db'),
      UPLOADS_PATH: join(dir, 'uploads'),
      ...(demo ? { CHOHLE_DEMO: 'true', DEMO_DATA_PATH: join(dir, 'demo') } : {})
    }
  })
  child.unref()
  return { url, pid: child.pid }
}

async function ready(url) {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`${url}/login`, { signal: AbortSignal.timeout(2000) })
      if (res.status < 500) return
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error(`The server did not come up. See its log.`)
}

function stop(pid) {
  try {
    process.kill(pid)
  } catch {
    /* already gone */
  }
}

async function up(demo) {
  if (!existsSync(entry)) throw new Error('No build found. Run `yarn build` first.')
  const dir = mkdtempSync(join(tmpdir(), 'chohle-live-'))
  const port = await freePort()
  let { url, pid } = start(dir, port, demo)
  try {
    await ready(url)
    if (!demo) {
      // The first start created the schema and the owner. The seed needs the
      // database to itself, so stop, seed, and start again.
      stop(pid)
      await new Promise((r) => setTimeout(r, 500))
      const seed = spawnSync(process.execPath, [join(root, 'scripts/seed-dev.mjs')], {
        cwd: root,
        env: { ...process.env, DATABASE_PATH: join(dir, 'chohle.db') },
        encoding: 'utf8'
      })
      if (seed.status !== 0) throw new Error(`Seeding failed: ${seed.stderr}`)
      ;({ url, pid } = start(dir, port, demo))
      await ready(url)
    }
  } catch (err) {
    stop(pid)
    throw new Error(`${err.message} (log: ${join(dir, 'server.log')})`)
  }
  writeFileSync(join(dir, 'pid'), String(pid))
  console.log(
    JSON.stringify(
      demo ? { url, dir, pid } : { url, username: USERNAME, password: PASSWORD, dir, pid }
    )
  )
}

function down(dir) {
  // Only ever delete a folder this script made.
  if (!dir || !resolve(dir).startsWith(resolve(tmpdir())) || !existsSync(join(dir, 'pid'))) {
    throw new Error('Pass the "dir" that `up` printed.')
  }
  stop(Number(readFileSync(join(dir, 'pid'), 'utf8')))
  rmSync(dir, { recursive: true, force: true })
  console.log('stopped')
}

const [command, arg] = process.argv.slice(2)
try {
  if (command === 'up') await up(arg === '--demo')
  else if (command === 'down') down(arg)
  else throw new Error('Usage: instance.mjs up [--demo] | down <dir>')
} catch (err) {
  console.error(err.message)
  process.exit(1)
}
