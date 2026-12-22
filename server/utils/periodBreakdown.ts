import type Database from 'better-sqlite3'

export interface PeriodBreakdown {
  byCategory: { name: string; total: number }[]
  recurring: { company: string; total: number; payments: number }[]
}

/**
 * Where the money of a span of months went and came from: expenses per
 * category, and what each income source paid. `from` and `to` are months
 * (YYYY-MM), both included.
 */
export function periodBreakdown(db: Database.Database, from: string, to: string): PeriodBreakdown {
  const byCategory = (
    db
      .prepare(
        `SELECT c.name AS name, SUM(e.amount_rappen) AS total
         FROM expenses e
         LEFT JOIN categories c ON c.id = e.category_id
         WHERE substr(e.date, 1, 7) BETWEEN ? AND ?
         GROUP BY e.category_id
         ORDER BY total DESC`
      )
      .all(from, to) as { name: string | null; total: number }[]
  ).map((r) => ({ name: r.name ?? 'Uncategorized', total: r.total }))

  const recurring = db
    .prepare(
      `SELECT s.company AS company, COALESCE(SUM(p.amount_rappen), 0) AS total, COUNT(p.id) AS payments
       FROM income_sources s
       LEFT JOIN income_payments p ON p.source_id = s.id AND p.month BETWEEN ? AND ?
       GROUP BY s.id
       ORDER BY s.company`
    )
    .all(from, to) as PeriodBreakdown['recurring']

  return { byCategory, recurring }
}
