// Open the database and apply pending migrations once at server startup.
import { backupDir, backupsToKeep, createBackup, pruneBackups } from '~~/server/utils/backup'
import { pendingMigrations } from '~~/server/utils/migrate'

export default defineNitroPlugin(() => {
  // Demo mode has no shared db; each per-session sandbox is migrated when built
  // from a template (see server/utils/demo.ts).
  if (isDemo()) return
  const db = useDb()

  // A migration cannot be undone and an older version cannot read the result,
  // so the books are copied first. If that copy cannot be made the upgrade
  // does not go ahead: better not started than changed without a way back.
  const pending = pendingMigrations(db)
  if (pending.length && backupsToKeep() > 0 && !import.meta.dev) {
    try {
      const backup = createBackup(db, {
        dir: backupDir(),
        uploads: process.env.UPLOADS_PATH || 'data/uploads',
        kind: 'before-upgrade'
      })
      pruneBackups(backupDir(), backupsToKeep())
      console.log(`[backup] before the upgrade: ${backupDir()}/${backup.name}`)
    } catch (err) {
      console.error(
        `[backup] Could not back up to ${backupDir()} before upgrading the database: ${(err as Error).message}\n` +
          'Nothing was changed. Free some space or fix the folder, or set CHOHLE_BACKUP_KEEP=0 to upgrade without a backup.'
      )
      process.exit(1)
    }
  }

  const { applied } = runMigrations(db)
  if (applied.length) {
    console.log(`[db] applied migrations: ${applied.join(', ')}`)
  }
})
