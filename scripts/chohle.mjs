#!/usr/bin/env node
// chohle's command line, for what must not be reachable from a browser.
//
//   chohle admin:create <username> [password] [--reset]
//   chohle backup:list
//   chohle backup:restore <name> [--yes]
//
// Creates an admin account. The password is taken from the second argument,
// from standard input when it is piped, or asked for without echo. With
// --reset an existing account gets the new password, becomes an active admin
// again and loses its two-factor setup: the way back in after a lockout.
//
// Standalone on purpose: it runs next to the built server in the production
// image, where there is no source tree, so it needs nothing but the database
// driver and the same password hash the app uses.
import {
  copyFileSync,
  cpSync,
  existsSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { pathToFileURL } from 'node:url'
import Database from 'better-sqlite3'
import { Hash } from '@adonisjs/hash'
import { Scrypt } from '@adonisjs/hash/drivers/scrypt'

export const MIN_PASSWORD_LENGTH = 10

export class CommandError extends Error {}

/** The hash nuxt-auth-utils verifies at sign-in (scrypt with its defaults). */
export function hashPassword(password) {
  return new Hash(new Scrypt({})).make(password)
}

/**
 * Create the admin, or with `reset` bring an existing account back. Returns
 * what happened, for the message.
 */
/** Leave a line in the admin's history, where the database already has one. */
function record(db, action, target) {
  if (
    !db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'audit_log'").get()
  ) {
    return false
  }
  db.prepare("INSERT INTO audit_log (actor, action, target) VALUES ('command line', ?, ?)").run(
    action,
    String(target).slice(0, 300)
  )
  return true
}

export function createAdmin(db, { username, passwordHash, reset = false }) {
  const name = String(username ?? '').trim()
  if (!name || name.length > 200 || /\s/.test(name)) {
    throw new CommandError('The username must be 1 to 200 characters without spaces.')
  }
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'users'").get()) {
    throw new CommandError(
      'This database has no accounts table yet. Start chohle once, so it can set the database up, then run this again.'
    )
  }

  const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(name)
  if (existing && !reset) {
    throw new CommandError(
      `The account "${name}" already exists. Add --reset to give it this password and make it an active admin again.`
    )
  }

  return db.transaction(() => {
    if (!existing) {
      db.prepare(
        "INSERT INTO users (username, name, password_hash, role, status) VALUES (?, ?, ?, 'admin', 'active')"
      ).run(name, name, passwordHash)
      record(db, 'cli.admin-create', name)
      return 'created'
    }
    // Everything that could keep the owner out goes: a lost password, a
    // disabled or demoted account, a lost authenticator.
    db.prepare(
      `UPDATE users SET password_hash = ?, role = 'admin', status = 'active',
              totp_enabled = 0, totp_secret_enc = NULL, totp_last_step = 0
       WHERE id = ?`
    ).run(passwordHash, existing.id)
    db.prepare('DELETE FROM user_recovery_codes WHERE user_id = ?').run(existing.id)
    db.prepare('DELETE FROM user_invites WHERE user_id = ?').run(existing.id)
    // Signed out everywhere. The table is newer than this command's first
    // version: on a database that has not been upgraded yet it is not there.
    if (
      db
        .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'user_sessions'")
        .get()
    ) {
      db.prepare('DELETE FROM user_sessions WHERE user_id = ?').run(existing.id)
    }
    record(db, 'cli.admin-reset', name)
    return 'reset'
  })()
}

export function checkPassword(password) {
  // Two lines piped in (as for `passwd`) would become one password with a line
  // break in it, which no login form can type: the account would be locked out.
  if (/[\r\n]/.test(password)) {
    throw new CommandError('The password must be a single line. Pipe it in once, not twice.')
  }
  if ([...password].length < MIN_PASSWORD_LENGTH) {
    throw new CommandError(`The password needs at least ${MIN_PASSWORD_LENGTH} characters.`)
  }
  return password
}

function ask(question, { echo = false } = {}) {
  return new Promise((resolve, reject) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true })
    let answered = false
    // Print the question, then swallow the echo of what is typed.
    rl.question(question, (answer) => {
      answered = true
      rl.close()
      if (!echo) process.stdout.write('\n')
      resolve(answer)
    })
    if (!echo) rl._writeToOutput = () => {}
    // Ctrl+D or Ctrl+C: closed without an answer.
    rl.on('close', () => {
      if (answered) return
      process.stdout.write('\n')
      reject(new CommandError('Cancelled. Nothing was changed.'))
    })
  })
}

async function readPassword(argument) {
  if (argument !== undefined) return argument
  if (!process.stdin.isTTY) {
    let piped = ''
    for await (const chunk of process.stdin) piped += chunk
    return piped.replace(/\r?\n$/, '')
  }
  const first = await ask('Password: ')
  if ((await ask('Repeat password: ')) !== first) {
    throw new CommandError('The two passwords are not the same.')
  }
  return first
}

// The folder names server/utils/backup.ts gives its backups.
const BACKUP_NAME = /^\d{4}-\d{2}-\d{2}_\d{6}_(nightly|before-upgrade)$/

function paths() {
  const database = process.env.DATABASE_PATH || 'data/chohle.db'
  return {
    database,
    uploads: process.env.UPLOADS_PATH || 'data/uploads',
    backups: process.env.BACKUP_PATH || join(dirname(database), 'backups')
  }
}

export function listBackups(dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((name) => BACKUP_NAME.test(name) && existsSync(join(dir, name, 'chohle.db')))
    .sort()
}

/**
 * Put a backup back. The app must not be running. The database that is
 * replaced is kept next to the new one, so a restore can itself be undone.
 * Uploaded files from the backup are put back; files added since stay.
 */
export function restoreBackup({ database, uploads, backups, name, now = new Date() }) {
  if (!BACKUP_NAME.test(String(name)) || !existsSync(join(backups, name, 'chohle.db'))) {
    throw new CommandError(
      `No backup "${name}" in ${backups}. See what is there with: chohle backup:list`
    )
  }
  const source = join(backups, name)
  let replaced = null
  const moved = []
  if (existsSync(database)) {
    // Never onto an earlier kept copy: two restores in the same second would
    // otherwise lose the original books.
    const base = `${database}.replaced-${now.toISOString().slice(0, 19).replace(/[-:T]/g, '')}`
    replaced = base
    for (let n = 2; existsSync(replaced); n++) replaced = `${base}-${n}`
    renameSync(database, replaced)
    moved.push('')
  }
  // The write-ahead log holds the old database's latest changes: it moves
  // with it, so the kept copy is complete. Left in place it would be replayed
  // into the restored database.
  for (const suffix of ['-wal', '-shm']) {
    if (replaced && existsSync(database + suffix)) {
      renameSync(database + suffix, replaced + suffix)
      moved.push(suffix)
    } else rmSync(database + suffix, { force: true })
  }
  try {
    copyFileSync(join(source, 'chohle.db'), database)
  } catch (err) {
    // Without this the app would start on an empty database. Put the old one
    // back, with its write-ahead log, and say so.
    try {
      rmSync(database, { force: true })
      for (const suffix of moved) renameSync(replaced + suffix, database + suffix)
    } catch {
      throw new CommandError(
        `The backup could not be copied (${err.message}) and the database could not be put back. ` +
          `It is kept as ${replaced}: with the app stopped, move it back to ${database}, ` +
          `and ${replaced}-wal and ${replaced}-shm, if they exist, to ${database}-wal and ${database}-shm.`
      )
    }
    throw new CommandError(`The backup could not be copied (${err.message}). Nothing was changed.`)
  }
  if (existsSync(join(source, 'uploads'))) {
    // With their times, so the next backup sees them as unchanged.
    cpSync(join(source, 'uploads'), uploads, {
      recursive: true,
      force: true,
      preserveTimestamps: true
    })
  }
  return { replaced }
}

const USAGE = `Usage:
  chohle admin:create <username> [password] [--reset]
  chohle backup:list
  chohle backup:restore <name> [--yes]

  Without a password argument it is read from standard input, or asked for.
  A password that starts with dashes goes after "--":
    chohle admin:create <username> --reset -- '--my-password'
  --reset   give an existing account this password, make it an active admin
            again and switch its two-factor sign-in off

  backup:restore puts a backup back. Stop the app first. --yes skips the
  question.`

/**
 * Split the arguments into options and operands. After `--` everything is an
 * operand, so a password may start with dashes.
 */
export function parseArgs(argv) {
  const end = argv.indexOf('--')
  const head = end < 0 ? argv : argv.slice(0, end)
  const flags = head.filter((a) => a.startsWith('--'))
  const operands = [
    ...head.filter((a) => !a.startsWith('--')),
    ...(end < 0 ? [] : argv.slice(end + 1))
  ]
  return { flags, operands }
}

async function main(argv) {
  const { flags, operands } = parseArgs(argv)
  const [command, username, password] = operands
  // A checkout keeps its settings in .env, which Nuxt loads for the app. Read
  // it here too, so both open the same database. What is already set in the
  // environment wins, as it does for the app.
  if (existsSync('.env')) process.loadEnvFile('.env')

  if (command === 'backup:list' && operands.length === 1 && !flags.length) {
    const { backups } = paths()
    const names = listBackups(backups)
    console.log(names.length ? names.join('\n') : `No backups in ${backups}.`)
    return
  }
  if (command === 'backup:restore') {
    if (operands.length !== 2 || flags.some((f) => f !== '--yes')) throw new CommandError(USAGE)
    const where = paths()
    // Said every time, --yes included: a server started without this .env
    // may be using another database than the one named here.
    console.log(
      `Database: ${resolve(where.database)}\nUploads:  ${resolve(where.uploads)}\nBackups:  ${resolve(where.backups)}`
    )
    if (!flags.includes('--yes')) {
      if (!process.stdin.isTTY) {
        throw new CommandError('Add --yes to restore without being asked.')
      }
      const answer = await ask(
        `This replaces ${where.database} with the backup ${username}. The app must be stopped. Type yes to go on: `,
        { echo: true }
      )
      if (answer.trim() !== 'yes') throw new CommandError('Cancelled. Nothing was changed.')
    }
    const { replaced } = restoreBackup({ ...where, name: username })
    // Into the restored database: its history should say it was put back.
    const restored = new Database(where.database)
    try {
      // A backup from before the history has no table for it yet. The note
      // is picked up by the app once it has migrated (recordPendingRestore).
      if (!record(restored, 'cli.backup-restore', username)) {
        writeFileSync(`${where.database}.restored`, username)
      }
      // The backup also holds the sign-ins of its day. Nobody is signed in
      // to a database that was just put back.
      if (
        restored
          .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'user_sessions'")
          .get()
      ) {
        restored.prepare('DELETE FROM user_sessions').run()
      }
    } catch (err) {
      // The restore is done; a missing history line must not read as a failure.
      console.warn(`The restore could not be noted in the history: ${err.message}`)
    } finally {
      restored.close()
    }
    console.log(
      `Restored ${username}.` +
        (replaced ? ` The database it replaced is kept as ${replaced}.` : '') +
        ' Start the app again.\n' +
        'Accounts, roles, passwords and MCP tokens are those of the backup: an account removed' +
        ' or a token revoked since then is back. Check Settings > Team and the MCP tokens.'
    )
    return
  }

  const unknown = flags.filter((f) => f !== '--reset')
  if (command !== 'admin:create' || !username || unknown.length || operands.length > 3) {
    throw new CommandError(USAGE)
  }
  const path = process.env.DATABASE_PATH || 'data/chohle.db'
  let db
  try {
    db = new Database(path, { fileMustExist: true })
  } catch {
    throw new CommandError(
      `No database at ${path}. Start chohle once, so it can create it, then run this again.`
    )
  }
  try {
    db.pragma('foreign_keys = ON')
    const passwordHash = await hashPassword(checkPassword(await readPassword(password)))
    const done = createAdmin(db, { username, passwordHash, reset: flags.includes('--reset') })
    console.log(
      done === 'created'
        ? `Admin "${username}" created.`
        : `Admin "${username}" has the new password. Two-factor sign-in is off for this account.`
    )
  } finally {
    db.close()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((err) => {
    console.error(err instanceof CommandError ? err.message : err)
    process.exit(1)
  })
}
