// A letter template may name these in braces; they are filled in when the
// template is applied, and the text stays editable afterwards.
export const LETTER_PLACEHOLDERS = ['customer', 'contact', 'date', 'sender'] as const

export type LetterVars = Partial<Record<(typeof LETTER_PLACEHOLDERS)[number], string>>

/** Replaces {customer}, {contact}, {date} and {sender}; anything else in braces stays. */
export function fillLetterPlaceholders(text: string, vars: LetterVars): string {
  return text.replace(/\{(\w+)\}/g, (whole, key: string) =>
    (LETTER_PLACEHOLDERS as readonly string[]).includes(key)
      ? (vars[key as keyof LetterVars] ?? '')
      : whole
  )
}

/** The address block of a customer, one line per entry, as it goes in the window. */
export function letterRecipient(c: {
  name?: string | null
  contact_person?: string | null
  street?: string | null
  zip?: string | null
  city?: string | null
  country?: string | null
}): string {
  const country = (c.country || 'CH').toUpperCase()
  return [
    c.name,
    c.contact_person,
    c.street,
    [c.zip, c.city].filter(Boolean).join(' '),
    // Inland mail carries no country line.
    country === 'CH' ? '' : country
  ]
    .map((line) => (line ?? '').trim())
    .filter(Boolean)
    .join('\n')
}
