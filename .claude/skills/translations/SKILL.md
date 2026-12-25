---
name: translations
description: Add, change or remove user-facing text in chohle. Every string lives in four locale files (en, de, fr, it) that must stay identical in keys and placeholders. Use whenever a page, component, email or error message gets new or different wording.
---

# Translations

Text lives in `shared/i18n/locales/{en,de,fr,it}.json`. English is the
reference; the other three carry the same keys.

## Add a string

1. Pick the key next to related ones (`settings.mcp.createButton`). Name it
   after what it is, not after its wording.
2. Add it to all four files, in the same position.
3. Use it: `$t('settings.mcp.createButton')` in a template, `t(...)` from
   `useI18n()` in script.
4. Variables are named placeholders, the same in every language:
   `"newToken": "Token \"{name}\""`.

## Wording

- Short, plain sentences. Say what happens, not how the code does it.
- **German:** Swiss spelling. `ss`, never `ß`. The app says **du**; a text that
  goes to customers (emails, invoices, quotes, letters) says **Sie**.
- **French:** **vous** everywhere, also in the assistant.
- Do not translate product and protocol names: chohle, QR-bill terms, IMAP, MCP.
- Avoid the characters `@`, `|` and unpaired `{` or `}` in a message. The i18n
  compiler treats them as syntax.

Swiss terms, the same one every time:

| English                           | German  | French  | Italian    |
| --------------------------------- | ------- | ------- | ---------- |
| quote you send to a customer      | Offerte | devis   | offerta    |
| quote you request from a supplier | Offerte | devis   | preventivo |
| VAT                               | MWST    | TVA     | IVA        |
| 1/100 of a franc                  | Rappen  | centime | centesimo  |

Not "Angebot" in German and not "offre" in French.

## Remove or rename

Remove the key from all four files and search the code for the old name. Keys
are sometimes built at run time (`t(\`status.${value}\`)`), so search for the
prefix too before deleting a group.

## Check

```bash
yarn locales:check
```

CI runs it too. It fails when a key is missing in a language, a placeholder
differs, a text contains `ß` or a word ruled out above, or the code passes
`t()` a fixed key that does not exist. A new ruled-out word goes into `RULED_OUT` in
`scripts/check-locales.mjs` as well. It cannot tell du from Sie; read for that.

Then look at the screen in at least German and English with the `live-check`
skill: German is usually the longest and shows where a layout breaks.
