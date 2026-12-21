---
name: db-migration
description: Change the chohle database schema with a migration - a new table, column, index or constraint, or a data fix. Use whenever stored data needs a different shape. Covers the append-only list, SQLite's limits and how to test against existing data.
---

# Database migration

Migrations are an ordered list in `server/utils/migrate.ts`. Each runs once, in
a transaction, when the server starts, and is recorded in `schema_migrations`.

## 1. Append, never edit

Add an entry at the end of the list with the next number:

```ts
{
  name: '0051_invoice_po_number',
  // Why the column exists, in a sentence or two.
  up: "ALTER TABLE invoices ADD COLUMN po_number TEXT NOT NULL DEFAULT ''"
}
```

A migration that is on `main` has already run on someone's database. Changing
its text changes nothing there. Fix a mistake with a new migration.

## 2. Mind what SQLite can do

- `ADD COLUMN` needs a default when the column is `NOT NULL`.
- A `CHECK` or a foreign key cannot be added to an existing column. Create a
  new table, copy the rows, drop the old one and rename, all in the same
  migration.
- **A rebuild of a table that other tables reference needs `fkOff: true` on the
  migration.** Without it, `DROP TABLE invoices` deletes every row of
  `invoice_items` through `ON DELETE CASCADE`. Do not write
  `PRAGMA foreign_keys = OFF` inside `up`: it has no effect in a transaction.
  Migrations `0028` and `0029` show the pattern.
- Money columns are `INTEGER` Rappen. Flags are `INTEGER` with
  `CHECK (x IN (0, 1))`. Timestamps are `TEXT` with `datetime('now')`.
- Give a foreign key an explicit `ON DELETE` rule and think about which one:
  deleting a customer must not silently delete paid invoices.

## 3. Follow the column through

- The demo seed (`server/utils/seedDemo.ts`), if demo data should have a value.
- The handlers and utils that read or write the table.
- The tax export and the PDFs, if the column shows up in a document.

## 4. Test

- `yarn test`: every test database is built by running all migrations, so a
  broken one fails everywhere.
- Test against existing data, not only an empty database: copy a database that
  was created before your change (`data/chohle.db` from a dev setup with
  `yarn seed`), point `DATABASE_PATH` at the copy and start the server. The old
  rows must survive with sensible values.
- Check that the server starts twice in a row. The second start must apply
  nothing.
