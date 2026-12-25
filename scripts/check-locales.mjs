// Compares the four locale files: every key must exist in all of them, with
// the same {placeholders}, and no message may contain an HTML-like tag or a word
// the word list rules out. A key the code passes to t() as fixed text must exist.
// Exits 1 and lists what is wrong.
//
//   yarn locales:check
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dir = join(root, 'shared/i18n/locales')
const LOCALES = ['en', 'de', 'fr', 'it']

// The part of the word list in .claude/skills/translations/SKILL.md that a
// pattern can decide.
const RULED_OUT = [
  { locale: 'de', pattern: /ß/, use: 'ss' },
  { locale: 'de', pattern: /angebot(?!en)/i, use: 'Offerte' },
  { locale: 'fr', pattern: /\boffres?\b/i, use: 'devis' }
]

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

for (const { locale, pattern, use } of RULED_OUT) {
  for (const [key, message] of catalogs[locale]) {
    const found = message.match(pattern)
    if (found) problems.push(`${key}: "${found[0]}" in ${locale}; use "${use}"`)
  }
}

// Keys written out as t('a.b'), $t('a.b'), td('a.b') or keypath="a.b". One that
// is chosen or put together at run time ('status.' + value) is not checked.
const USED_KEYS = [/(?<![\w.])\$?td?\(\s*(['"`])([\w.-]+)\1\s*[,)]/g, /\skeypath=(")([\w.-]+)"/g]
for (const folder of ['app', 'server', 'shared']) {
  for (const entry of readdirSync(join(root, folder), { recursive: true })) {
    if (!/\.(vue|ts)$/.test(entry)) continue
    const code = readFileSync(join(root, folder, entry), 'utf8')
    for (const [, , key] of USED_KEYS.flatMap((pattern) => [...code.matchAll(pattern)])) {
      if (!keys.has(key))
        problems.push(`${key}: used in ${join(folder, entry)}, but does not exist`)
    }
  }
}

if (problems.length) {
  console.error(problems.join('\n'))
  console.error(`\n${problems.length} problem(s) in ${keys.size} keys.`)
  process.exit(1)
}
console.log(`${keys.size} keys, identical in ${LOCALES.join(', ')}.`)
