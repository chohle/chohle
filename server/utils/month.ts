/**
 * True for "YYYY-MM" with a real month, at most ten years from this one. The
 * month pages look up public holidays per year from an outside service, so a
 * request must not be able to ask for any year it likes.
 */
export function isNearMonth(value: string, now = new Date()): boolean {
  const m = /^(\d{4})-(\d{2})$/.exec(value)
  if (!m) return false
  const month = Number(m[2])
  return month >= 1 && month <= 12 && Math.abs(Number(m[1]) - now.getFullYear()) <= 10
}
