// The values that ship in .env.example and must never reach production. Whole
// values only: a real secret that merely starts with "change-me" is fine.
export const PLACEHOLDER_PASSWORD = 'change-me'
const PLACEHOLDERS = new Set([PLACEHOLDER_PASSWORD, 'change-me-to-a-long-random-string'])

export function isPlaceholderSecret(value: string): boolean {
  return PLACEHOLDERS.has(value.trim().toLowerCase())
}
