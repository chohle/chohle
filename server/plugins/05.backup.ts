// Nightly backup of the database and the uploads (server/utils/backup.ts).
//
// Checked every 10 minutes: once the clock in Europe/Zurich has passed 03:00
// and there is no nightly backup from today yet, one is taken. So an instance
// that was off at 03:00 catches up when it starts, and a restart during the
// day does not take a second one.
import {
  backupDir,
  backupsToKeep,
  createBackup,
  listBackups,
  pruneBackups
} from '~~/server/utils/backup'

const TZ = 'Europe/Zurich'
const HOUR = 3
const TICK_MS = 10 * 60 * 1000
const FIRST_RUN_DELAY_MS = 90 * 1000

function nowInTz(): { day: string; hour: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit'
  }).formatToParts(new Date())
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  return { day: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')) }
}

function dayInTz(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(iso))
}

function tick(): void {
  const { day, hour } = nowInTz()
  if (hour < HOUR) return
  const dir = backupDir()
  try {
    const done = listBackups(dir).some((b) => b.kind === 'nightly' && dayInTz(b.takenAt) === day)
    if (done) return
    const backup = createBackup(useDb(), {
      dir,
      uploads: process.env.UPLOADS_PATH || 'data/uploads',
      kind: 'nightly'
    })
    const removed = pruneBackups(dir, backupsToKeep())
    console.log(
      `[backup] ${dir}/${backup.name}` + (removed.length ? `, removed ${removed.length} old` : '')
    )
  } catch (err) {
    console.error(`[backup] failed, will try again: ${(err as Error).message}`)
  }
}

export default defineNitroPlugin(() => {
  // Not in `nuxt dev`: a development database is rebuilt, not restored.
  if (process.env.NODE_ENV === 'test' || isDemo() || import.meta.dev) return
  const keep = backupsToKeep()
  if (keep === 0) {
    console.log('[backup] switched off (CHOHLE_BACKUP_KEEP=0)')
    return
  }
  console.log(`[backup] nightly after ${HOUR}:00 ${TZ} to ${backupDir()}, keeping ${keep}`)
  const timer = setInterval(tick, TICK_MS)
  ;(timer as { unref?: () => void }).unref?.()
  setTimeout(tick, FIRST_RUN_DELAY_MS).unref?.()
})
