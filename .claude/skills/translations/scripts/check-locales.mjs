// Compares the four locale files: every key must exist in all of them, with
// the same {placeholders}, and no message may contain an HTML-like tag. Exits 1
// and lists what differs.
//
//   node .claude/skills/translations/scripts/check-locales.mjs
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../shared/i18n/locales')
const LOCALES = ['en', 'de', 'fr', 'it']

function flatten(node, prefix = '', out = new Map()) {
  for (const [key, value] of Object.entries(node)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (value && typeof value === 'object') flatten(value, path, out)
    else out.set(path, String(value))
  }
  return out
}

// A variable may be used more than once; what matters is which ones are used.
const placeholders = (text) =>
  [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort().join(',')

const catalogs = Object.fromEntries(
  LOCALES.map((l) => [l, flatten(JSON.parse(readFileSync(join(dir, `${l}.json`), 'utf8')))])
)
const keys = new Set(LOCALES.flatMap((l) => [...catalogs[l].keys()]))
const problems = []

for (const key of [...keys].sort()) {
  const missing = LOCALES.filter((l) => !catalogs[l].has(key))
  if (missing.length) {
    problems.push(`${key}: missing in ${missing.join(', ')}`)
    continue
  }
  // The i18n compiler refuses a message that looks like HTML, but only in the
  // dev server: a build passes and the page then fails to load for developers.
  const tagged = LOCALES.filter((l) => /<\/?[a-zA-Z][^>]*>/.test(catalogs[l].get(key)))
  if (tagged.length) {
    problems.push(`${key}: contains <...> in ${tagged.join(', ')}; pass it in as a {placeholder}`)
  }
  const expected = placeholders(catalogs.en.get(key))
  const off = LOCALES.filter((l) => placeholders(catalogs[l].get(key)) !== expected)
  if (off.length) problems.push(`${key}: placeholders differ from en in ${off.join(', ')}`)
}

if (problems.length) {
  console.error(problems.join('\n'))
  console.error(`\n${problems.length} problem(s) in ${keys.size} keys.`)
  process.exit(1)
}
console.log(`${keys.size} keys, identical in ${LOCALES.join(', ')}.`)
