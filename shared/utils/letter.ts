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

export type AddressProblem = 'short' | 'zip' | 'many'

/**
 * What looks wrong with an address block before it goes in the post. A check
 * of its form only: whether the address exists is not known here.
 */
export function addressProblems(recipient: string): AddressProblem[] {
  const lines = recipient
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
  const problems: AddressProblem[] = []
  // A name, a street or P.O. box, and the postcode with the place.
  if (lines.length < 3) problems.push('short')
  // The window holds six lines at a readable size.
  if (lines.length > 6) problems.push('many')
  const last = lines[lines.length - 1] ?? ''
  // The last line without a digit is a country; the postcode is above it.
  const abroad = lines.length > 1 && !/\d/.test(last)
  const place = abroad ? lines[lines.length - 2]! : last
  // Abroad the forms differ: four or more digits in a row, "114 55", or a
  // British postcode. A house number alone is not one.
  const ok = abroad
    ? /\d{4,}|\d{3} \d{2}|[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}/.test(place)
    : /^(CH-|FL-|LI-)?\d{4}\s+\p{L}/u.test(place)
  if (!ok) problems.push('zip')
  return problems
}
