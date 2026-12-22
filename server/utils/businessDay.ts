// "Today" for due dates and expiry is the day in Switzerland, not in UTC: the
// container runs in UTC, where the date changes one to two hours late.
export function businessDay(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Zurich',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(now)
}
