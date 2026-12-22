# Backups

chohle backs up its own data: a consistent copy of the database and the
uploaded files (receipts, logos, quote documents), one folder per backup.

## When

- **Every night**, after 03:00 Swiss time. An instance that was off at that
  time catches up when it starts.
- **Before an upgrade changes the database.** The new version copies the books
  as the old version left them, then migrates. If that copy cannot be made, the
  upgrade does not start and nothing is changed.

## Where

In `backups/` next to the database: `/app/data/backups` in the Docker setup,
which is inside the `appdata` volume.

```
backups/
  2026-03-14_020512_nightly/
    chohle.db
    uploads/
  2026-03-15_084211_before-upgrade/
```

A file that has not changed since the previous backup is not copied again, so
keeping many backups of the same receipts takes little extra space.

> **These backups share a disk with the data.** They get you out of a bad
> upgrade, a mistake or a damaged database. They do not survive the loss of the
> server. Copy the folder somewhere else on a schedule, or set `BACKUP_PATH` to
> a folder on another disk.

## Settings

| Variable             | Default                         | Meaning                                              |
| -------------------- | ------------------------------- | ---------------------------------------------------- |
| `CHOHLE_BACKUP_KEEP` | `7`                             | Nightly backups kept. `0` switches all backups off.  |
| `BACKUP_PATH`        | `backups/` next to the database | Folder for the backups. Must be writable by the app. |

The last three upgrade backups are kept as well, whatever the nightly number.
Backups are not taken in demo mode or by `yarn dev`.

## Restoring

Restoring replaces the current database with the one from the backup. Uploaded
files from the backup are put back; files added since stay. The database that
is replaced is kept next to the new one (`chohle.db.replaced-…`), so a restore
can be undone.

**Stop the app first.** A restore under a running app can damage the database.

```sh
# Production (docker-compose.prod.yml)
docker compose -f docker-compose.prod.yml stop app
docker compose -f docker-compose.prod.yml run --rm app chohle backup:list
docker compose -f docker-compose.prod.yml run --rm app chohle backup:restore 2026-03-14_020512_nightly
docker compose -f docker-compose.prod.yml start app
```

Without Docker, in the project folder with the app stopped: `yarn chohle
backup:list` and `yarn chohle backup:restore <name>`.

To go back to an **older version** of chohle after an upgrade, restore the
`before-upgrade` backup and start the older image: an older version cannot read
a database a newer one has migrated.

## What is not in a backup

- Your `.env`. Keep `CHOHLE_SECRET` somewhere safe: without it the stored
  mailbox and bank credentials in a backup cannot be read.
- The backups themselves, when `BACKUP_PATH` points into the uploads folder.
