---
paths:
  - 'app/**'
  - 'shared/i18n/**'
---

# Frontend

## Pages and components

- `<script setup lang="ts">`, Composition API.
- Load data with `useFetch` or `$fetch` against `/api`. Business rules stay on
  the server; the client does not decide totals, statuses or permissions.
- Use the existing building blocks (`UiCard`, `UiSectionLabel`, `UiPageHead`,
  `EmptyState`, the `ed-btn` button classes) before writing new markup.
- Formatted text is edited with `RichTextEditor`; a form that can be left with
  unsaved edits gets `UnsavedChangesGuard`. Do not copy their markup.
- A page with tabs keeps each tab in its own component (`SettingsTeam`,
  `SettingsMailSync`); the page only holds what the tabs share.
- A failed request shows a toast or an error state. An empty list must not be
  shown when loading failed.
- Destructive actions ask first (`useConfirm`).
- A page members may open is listed in `shared/permissions.ts`, and must not
  load admin-only data for them.
- A page gets its place in the navigation in `app/composables/useAppNav.ts`.
  The desktop sidebar (`AppSidebar`) and the phone's tab bar (`MobileNav`) both
  render that list; do not add a link to only one of them.
- HTML from outside (emails) is rendered only through `InboundHtml`.
- A button or link that adds, changes, sends or deletes something gets the
  attribute `data-write`. An account that only reads (the accountant role) is
  then not shown it. A page that saves on its own (on a step change, before a
  preview) asks `useCanWrite()` first.

## Styles

- No `<style>` blocks in `.vue` files. Styles live in `app/assets/scss/`, one
  file per component (`components/_name.scss`) or page (`pages/_name.scss`),
  registered in `main.scss`.
- One BEM block per file, named after the component or page (`.settings-team`,
  `.page-profile`), with elements nested as `&__element`.
- A `:style` binding is only for a value computed at runtime (a width, a
  colour from data).
- Emails and printed letters are the exception: their HTML is built on the
  server and needs its CSS inline.

## Text

- No hard-coded UI text. Every string is a key in `shared/i18n/locales/`, in all
  four files: `en`, `de`, `fr`, `it`.
- German is Swiss German spelling: `ss`, never `ß`.
- Dates are shown with `dateCh`, amounts with the existing CHF formatters.
- Use the `translations` skill when adding or changing keys.
