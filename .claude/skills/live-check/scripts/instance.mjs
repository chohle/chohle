// Starts and stops a throwaway chohle instance for the live-check skill:
// the production build, a temporary data folder with demo data, a free port.
//
//   node instance.mjs up [--demo]   prints {url, username, password, dir, pid}
//   node instance.mjs down <dir>    stops it and deletes the folder
import { spawn, spawnSync } from 'node:child_process'
import {
  existsSync,
  lstatSync,
  mkdtempSync,
  openSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const entry = join(root, '.output/server/index.mjs')
const PREFIX = 'chohle-live-'
const MARKER = '.live-check-pid'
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
    // Nothing is inherited but what Node needs to run: SMTP, demo or database
    // settings exported in the caller's shell must not reach this instance.
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: String(port),
      NUXT_SITE_URL: url,
      NUXT_APP_SECRET: 'live-check-session-secret-0123456789abcdef',
      CHOHLE_SECRET: 'live-check-data-secret-0123456789abcdef',
      CHOHLE_TEAM: 'true',
      NUXT_PUBLIC_TEAM: 'true',
      DATABASE_PATH: join(dir, 'chohle.db'),
      UPLOADS_PATH: join(dir, 'uploads'),
      // A name under .invalid never resolves, so no mail can leave this
      // instance, whatever listens on this machine.
      NUXT_SMTP_HOST: 'live-check.invalid',
      NUXT_SMTP_PORT: '2525',
      CHOHLE_DEMO: demo ? 'true' : 'false',
      DEMO_DATA_PATH: join(dir, 'demo')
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
  const dir = mkdtempSync(join(tmpdir(), PREFIX))
  const port = await freePort()
  let { url, pid } = start(dir, port, demo)
  try {
    await ready(url)
    if (!demo) {
      // The first start created the schema. The admin command and the seed
      // need the database to themselves, so stop, run both, and start again.
      stop(pid)
      await new Promise((r) => setTimeout(r, 500))
      const admin = spawnSync(
        process.execPath,
        [join(root, 'scripts/chohle.mjs'), 'admin:create', USERNAME, PASSWORD],
        {
          cwd: root,
          env: { PATH: process.env.PATH, DATABASE_PATH: join(dir, 'chohle.db') },
          encoding: 'utf8'
        }
      )
      if (admin.status !== 0) throw new Error(`Creating the admin failed: ${admin.stderr}`)
      const seed = spawnSync(process.execPath, [join(root, 'scripts/seed-dev.mjs')], {
        cwd: root,
        env: {
          PATH: process.env.PATH,
          HOME: process.env.HOME,
          DATABASE_PATH: join(dir, 'chohle.db')
        },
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
  // The marker names the folder it was written for, so a copy of an instance
  // folder is not mistaken for one.
  writeFileSync(join(dir, MARKER), JSON.stringify({ dir: realpathSync(dir), pid }))
  console.log(
    JSON.stringify(
      demo ? { url, dir, pid } : { url, username: USERNAME, password: PASSWORD, dir, pid }
    )
  )
}

// Only a folder that `up` made is ever stopped or deleted: it sits directly in
// the temp folder (compared by real path, so no symlink leads elsewhere), has
// our name prefix and carries the marker `up` wrote for exactly this path.
function ownFolder(dir) {
  if (!dir || !existsSync(dir) || lstatSync(dir).isSymbolicLink()) return null
  const real = realpathSync(dir)
  if (dirname(real) !== realpathSync(tmpdir()) || !basename(real).startsWith(PREFIX)) return null
  try {
    const marker = JSON.parse(readFileSync(join(real, MARKER), 'utf8'))
    return marker.dir === real && Number.isInteger(marker.pid) ? { real, pid: marker.pid } : null
  } catch {
    return null
  }
}

function down(dir) {
  const own = ownFolder(dir)
  if (!own) throw new Error('Pass the "dir" that `up` printed.')
  stop(own.pid)
  rmSync(own.real, { recursive: true, force: true })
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
