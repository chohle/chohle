// Values that ship in .env.example and must never reach production.
export function isPlaceholderSecret(value: string): boolean {
  return /^change[-_ ]?me/i.test(value.trim())
}
