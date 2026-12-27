# Changelog

## [0.2.1](https://github.com/chohle/chohle/compare/v0.2.0...v0.2.1) (2026-12-27)


### Documentation

* written changelog for 0.2.0 ([#182](https://github.com/chohle/chohle/issues/182)) ([44f3150](https://github.com/chohle/chohle/commit/44f3150f6bfeaa8e37292360b9e36b51ed6e3d2f))

## [0.2.0](https://github.com/chohle/chohle/compare/v0.1.0...v0.2.0) (2026-12-27)

chohle 0.2.0 sends payment reminders as letters, finishes the letters feature and closes the findings of a security audit. **We recommend that everyone on 0.1.0 upgrades.**

A big thank you to [@Tringin](https://github.com/Tringin), who proposed the letters feature, built reminders by letter, and fixed the reminder amounts, the Activity page and the wording in all four languages.

### Before you upgrade

Nothing in `.env` has to change, unless you pinned a version with `CHOHLE_TAG` or switched backups off. Two things to know, the rest is in **[Upgrading](UPGRADING.md#from-010)**:

- Unassigned mail that nobody handled for a year is deleted from the first start on. File old mail before you upgrade.
- In company mode only admins mark invoices paid or unpaid and change paid ones.

```sh
docker pull ghcr.io/chohle/chohle:0.2.0
```

### Letters and reminders

- **Payment reminders by letter.** Remind a customer who has no email address: the letter and the invoice with its QR-bill come as one PDF, and the reminder is logged. ([docs](features/reminders.md#by-letter)) By [@Tringin](https://github.com/Tringin) in [#165](https://github.com/chohle/chohle/pull/165).
- **Signature.** Upload a picture of your signature once and print it on the letters where you want it.
- **Notes while you write** when the address looks incomplete, or when the same letter already went to this customer.
- **Delete a finished letter**, for example a test. Deleting a reminder letter takes the reminder back. ([docs](features/letters.md)) [#177](https://github.com/chohle/chohle/pull/177)

Sending letters through ePost is still work in progress and has not yet run against ePost itself.

### Interface

- The buttons of an invoice, quote or letter stay in reach at the bottom of the window, with a note about unsaved changes. [#169](https://github.com/chohle/chohle/pull/169), [#179](https://github.com/chohle/chohle/pull/179)
- Activity is shown in your language and shows the amount of unpaid invoices instead of CHF 0. By [@Tringin](https://github.com/Tringin) in [#166](https://github.com/chohle/chohle/pull/166) and [#167](https://github.com/chohle/chohle/pull/167).
- The same words for the same things in German, French, Italian and English, checked automatically from now on. By [@Tringin](https://github.com/Tringin) in [#168](https://github.com/chohle/chohle/pull/168).

### Fixed

- Payment reminders show the right amount and Swiss dates, and the text on the QR-bill is black as the standard asks. By [@Tringin](https://github.com/Tringin) in [#162](https://github.com/chohle/chohle/pull/162).
- One broken email no longer stops mail sync, and an inbox with more than 200 new mails is read completely. [#172](https://github.com/chohle/chohle/pull/172), [#175](https://github.com/chohle/chohle/pull/175)

### Security

- Five serious findings are closed: a doctored link to the invoice print page could run script as the admin, and crafted emails or images could stall the server. [#170](https://github.com/chohle/chohle/pull/170), [#178](https://github.com/chohle/chohle/pull/178)
- Two-factor codes are limited per account. Password links and MCP tokens end with the admin who issued them. Older ones can be an exception, see [Upgrading](UPGRADING.md#from-010). [#171](https://github.com/chohle/chohle/pull/171), [#174](https://github.com/chohle/chohle/pull/174)
- Members no longer reach procurement data through invoices, quotes or customers. [#173](https://github.com/chohle/chohle/pull/173)
- Restoring a backup ends old sign-ins. [#175](https://github.com/chohle/chohle/pull/175)
- A password link for an account in use goes to its owner by email, and a mailbox connected from now on is no longer read once the admin who connected it has left. [#176](https://github.com/chohle/chohle/pull/176)

<details>
<summary>Every change, commit by commit</summary>

#### Features

* delete finished letters, print a signature, and get warned about an address or a duplicate ([#177](https://github.com/chohle/chohle/issues/177)) ([b64ab6e](https://github.com/chohle/chohle/commit/b64ab6ebdbae80f49bdd54f14387694f1d635373))
* send a payment reminder as a letter, with the invoice and QR-bill behind it ([#165](https://github.com/chohle/chohle/issues/165)) ([e8e1272](https://github.com/chohle/chohle/commit/e8e127281d35d8b284631fd67d25fe4fbdacbfb6))
* the buttons of an invoice or quote stay on a line at the bottom of the window ([#169](https://github.com/chohle/chohle/issues/169)) ([c26d88b](https://github.com/chohle/chohle/commit/c26d88b5b33977a3b3bb7e24fdabb8d235acc587))

#### Bug Fixes

* a crafted HTML mail can no longer stall or crash mail sync (domutils 4.1.2) ([#178](https://github.com/chohle/chohle/issues/178)) ([36a4b1c](https://github.com/chohle/chohle/commit/36a4b1ce1c5f94a556ceef2f99ded3427a52ee69))
* close five ways to run script as an admin or stall the server ([#170](https://github.com/chohle/chohle/issues/170)) ([98905a0](https://github.com/chohle/chohle/commit/98905a023125f09f082ec434f5d43f1e5dcd7b0a))
* correct amounts and dates in payment reminders, and black text on the QR-bill ([#162](https://github.com/chohle/chohle/issues/162)) ([9c433ed](https://github.com/chohle/chohle/commit/9c433edcef60cf815354f30d69a01bcd9f61df6b))
* links, tokens and code guessing no longer outlast or bypass an account's protection ([#171](https://github.com/chohle/chohle/issues/171)) ([77ce00d](https://github.com/chohle/chohle/commit/77ce00d3aac2959a90adc215dedc3fb47430ba24))
* mail sync takes every mail of a busy inbox, and a restore ends old sign-ins ([#175](https://github.com/chohle/chohle/issues/175)) ([115be71](https://github.com/chohle/chohle/commit/115be711db8743d3b6233aac6b14d5345a84f655))
* members and procurement, paid invoices, templates and size limits ([#173](https://github.com/chohle/chohle/issues/173)) ([0f05bee](https://github.com/chohle/chohle/commit/0f05bee86c49c7ecf2400e0423eb30791784a15d))
* one bad mail no longer stops mail sync, and the assistant shows what a signature will say ([#172](https://github.com/chohle/chohle/issues/172)) ([6b1b1f0](https://github.com/chohle/chohle/commit/6b1b1f093edd57e4847668b99c136f349c647b61))
* paid invoices are the admin's, and a reply is filed only when its sender is known ([#176](https://github.com/chohle/chohle/issues/176)) ([1db9e4d](https://github.com/chohle/chohle/commit/1db9e4d66b8cd6f597cfe360b274627091ae2bf5))
* pictures in mails your customers already received are no longer deleted ([#180](https://github.com/chohle/chohle/issues/180)) ([d184eaf](https://github.com/chohle/chohle/commit/d184eaf498beb304ad936d0bdcbd0f7b06647883))
* say things the same way in all four languages, checked in CI ([#168](https://github.com/chohle/chohle/issues/168)) ([5988cd1](https://github.com/chohle/chohle/commit/5988cd14889cf3c9455ba36b5105b7606135957b)), refs [#164](https://github.com/chohle/chohle/issues/164)
* show the Activity entries in the language of the app ([#167](https://github.com/chohle/chohle/issues/167)) ([5a01cfb](https://github.com/chohle/chohle/commit/5a01cfbef62db3622919d204ee943e741985af08))
* show the amount of unpaid invoices in Activity ([#166](https://github.com/chohle/chohle/issues/166)) ([24f5458](https://github.com/chohle/chohle/commit/24f545829bdf718c8c67cf19eabde1d458bee4dd))
* sign-in limits, SSO ties and sessions hold in the corner cases ([#174](https://github.com/chohle/chohle/issues/174)) ([e917c2c](https://github.com/chohle/chohle/commit/e917c2c4b862fa58952ab42acbf994d053a92621))
* the line of a form's action bar meets the line above the account in the sidebar ([#179](https://github.com/chohle/chohle/issues/179)) ([ee481f1](https://github.com/chohle/chohle/commit/ee481f1436dec68b38d7406fd4d3c42429752b53))

#### Documentation

* written changelog for 0.1.0 ([#160](https://github.com/chohle/chohle/issues/160)) ([c6cc53a](https://github.com/chohle/chohle/commit/c6cc53aa4190ee55c6a579f264f5828947af5ced))

</details>

## [0.1.0](https://github.com/chohle/chohle/compare/v0.0.1...v0.1.0) (2026-12-23)

chohle 0.1.0 is the first release that works for a company as well as for one person. It adds users with roles, safer sign-in, letters, an MCP server, automatic backups and a reworked interface.

### Before you upgrade from 0.0.1

This release changes how the admin account is created and renames settings in `.env`. Back up your data volume, then follow **[Upgrading](UPGRADING.md)** step by step. In short:

- `NUXT_SESSION_PASSWORD` is now `NUXT_APP_SECRET`. The app refuses to start with placeholder secrets or the password `change-me`.
- `NUXT_ADMIN_USERNAME` and `NUXT_ADMIN_PASSWORD` are no longer read. Your account and its password stay as they are in the database.
- Copy `docker-compose.prod.yml` and `Caddyfile` again, then `pull` and `up -d`. The first start backs up the data, then migrates the database. Everyone is signed out once.

```sh
docker pull ghcr.io/chohle/chohle:0.1.0
```

### For companies

- **Company mode.** With `CHOHLE_TEAM=true` an admin invites users by email and each sets their own password. Without it, chohle stays a tool for one person. ([docs](features/team.md))
- **Three roles.** Admins do everything. Members work with customers, quotes, invoices, sales projects and letters, and do not see the books. Accountants read the books and the tax export and change nothing.
- **A start page for members** with the documents that wait and their own latest ones.
- **History.** Admins see what users changed, every sign-in and every refused attempt, kept for two years. Changes chohle makes by itself, such as a scheduled bank sync, are not listed. Invoices and quotes show who created them. ([docs](features/history.md))

### Signing in

- The admin account is created with a command on the server: `chohle admin:create <username>`. The same command with `--reset` is the way back in after a lost password.
- **Two-factor sign-in** with an authenticator app. In company mode an admin can require it for everyone. ([docs](features/two-factor.md))
- **Sign-in with Google or Microsoft**, switched on in `.env`. ([docs](features/sso.md))
- **Signed-in devices** under Profile, with sign out everywhere else. A sign-in from a browser the account has not used before sends an email. ([docs](features/sessions.md))

### New features

- **Letters.** Write a letter to a customer as a PDF for a C5 or C4 window envelope, with templates and a history per customer. ([docs](features/letters.md))
- **Letters by post through ePost** (work in progress). With an ePost API key an admin can hand a finished letter to ePost to be printed and posted. It is built against ePost's published API and has not yet run against ePost itself; try it on ePost's test system first.
- **MCP server.** Connect an assistant you already use to your books with an access token. ([docs](features/mcp.md))
- **Invoices.** Set the due date on a draft and save it to send later.
- **Backups.** A backup every night and before an upgrade that changes the database, with a restore command. ([docs](features/backups.md))
- **Tax export.** A cleaner PDF report, a chronological CSV journal, receipts per vendor, and a receipt progress view where a missing receipt can be marked as not needed.
- **Activity.** A real custom date range.

### Interface

- Navigation grouped by task: Invoicing, Finance, Mail and Catalog, with History in its own Administration section.
- On a phone: a tab bar with one tab per area, and Conversations and the pipeline board fit the screen.
- Dashboard with one period filter, tiles for income, expenses, open invoices and expected salary, and the figures above the bars.
- Conversations with one filter bar, a customer filter, search and a chat layout.
- The pipeline board shows stage names in full and drags more steadily.

### Changed

- **MWST and totals are exact to the Rappen** instead of rounded to 5 Rappen. Invoices and quotes that were already sent keep their amounts, and so do expenses booked before the upgrade.
- Customers with issued invoices can no longer be deleted.
- Bank matching leaves payments in a foreign currency unmatched instead of marking a CHF invoice as paid.
- Emails you receive show remote images only after you choose to load them.
- The container no longer runs as root. A folder you mounted yourself must be readable and writable by uid 1000.
- A failed email now says why it could not be sent.
- Outside Docker, Node.js 22.22+ or 24.15+ is required. The image runs on Node.js 26.

### Security

- Requests are rate-limited per client address, and repeated wrong passwords are slowed down.
- `CHOHLE_SECRET` can be rotated with `CHOHLE_SECRET_PREVIOUS`; connected mailboxes and bank connections keep working.
- Fixes from a security review of sign-in, sessions, demo mode, uploads and the rendering of incoming email, including a path traversal in the demo reset.
- Dependencies updated to releases with security fixes (Nuxt, Vite, nodemailer, undici and others).

### Fixed

- Invoice and quote PDFs run over several pages when they need to, and print the currency once on the total lines.
- History and signed-in devices show times in your own time zone.
- Missing records show a not-found page instead of an empty one.

<details>
<summary>Every change, commit by commit</summary>

#### Features

* a finished letter can be sent by post through ePost ([#158](https://github.com/chohle/chohle/issues/158)) ([239b3e1](https://github.com/chohle/chohle/commit/239b3e171047ef2f3c699e9594cb5b1b43cc9b67))
* accountant role that reads the books and the tax export and changes nothing ([#134](https://github.com/chohle/chohle/issues/134)) ([997807b](https://github.com/chohle/chohle/commit/997807b0bb33e74d5f0105fcb82a50bde80926c3))
* **activity:** real custom date range and a stat card that follows the period ([#83](https://github.com/chohle/chohle/issues/83)) ([246b2df](https://github.com/chohle/chohle/commit/246b2dfba375e508e94c1dd1dd01f78872d766fb))
* automatic nightly and pre-upgrade backups, with a restore command ([#131](https://github.com/chohle/chohle/issues/131)) ([4526d4d](https://github.com/chohle/chohle/commit/4526d4d13cce8916b8c44aff092fdb63dc42930c))
* Conversations with one filter bar, a customer filter and a chat layout ([#149](https://github.com/chohle/chohle/issues/149)) ([6eb84e9](https://github.com/chohle/chohle/commit/6eb84e91030ec6f1ead33bc7ba84d7f0262a899b))
* dashboard tiles for income, expenses, open invoices and expected salary, and figures above the bars ([#156](https://github.com/chohle/chohle/issues/156)) ([5478916](https://github.com/chohle/chohle/commit/5478916b837f56d5ef38dc6dfd325f44631e08fb))
* dashboard with one period filter and a chart that shows each month's figures ([#144](https://github.com/chohle/chohle/issues/144)) ([f8ea710](https://github.com/chohle/chohle/commit/f8ea710ed042ebd5f9f971dd669a18d8f1bdbf6c))
* dropdown arrows turn when open and the account menu is tidier ([#145](https://github.com/chohle/chohle/issues/145)) ([1d27f19](https://github.com/chohle/chohle/commit/1d27f19bdfeef6aa4bf75a8d28dab20817b69828))
* history of every change, sign-in and refused attempt for admins; invoices and quotes show who created them ([#133](https://github.com/chohle/chohle/issues/133)) ([a5c6f5c](https://github.com/chohle/chohle/commit/a5c6f5c843553cb760f497bc94e137da989f4063))
* letters to customers as a PDF for a window envelope, with templates and a history per customer ([#157](https://github.com/chohle/chohle/issues/157)) ([bd71819](https://github.com/chohle/chohle/commit/bd71819d94c809a7a7e394b573c77ee25e0a5e85))
* MCP server so an assistant you already use can work with your books ([#123](https://github.com/chohle/chohle/issues/123)) ([b04295c](https://github.com/chohle/chohle/commit/b04295c667b4198e42fff1894c37f7ad3fdb6c3a))
* members get a start page with the documents that wait and their own latest ones ([#135](https://github.com/chohle/chohle/issues/135)) ([2e8fc36](https://github.com/chohle/chohle/commit/2e8fc36e1eb57fcac60cecb6ab8a7bba9f925e18))
* navigation grouped by task: Invoicing, Finance, Mail and a Catalog ([#155](https://github.com/chohle/chohle/issues/155)) ([2b36c0e](https://github.com/chohle/chohle/commit/2b36c0e44c0053e8a1a64f4a3f62688600b4bbbd))
* phone navigation with a tab per area and a sheet of its pages ([#143](https://github.com/chohle/chohle/issues/143)) ([ca9238d](https://github.com/chohle/chohle/commit/ca9238d0e1633d30ae93b8262f2cb5bec0087de9))
* rate-limit requests per client address ([#119](https://github.com/chohle/chohle/issues/119)) ([95e092a](https://github.com/chohle/chohle/commit/95e092abbd248ea04d7aac2f4fed484797a0b759))
* search in Conversations, and Conversations and the pipeline board fit a phone ([#147](https://github.com/chohle/chohle/issues/147)) ([5c57585](https://github.com/chohle/chohle/commit/5c57585837a55bd5657e1a99f872fd6978c79e7a))
* **security:** rotate CHOHLE_SECRET with CHOHLE_SECRET_PREVIOUS, existing mailboxes and bank connections keep working (see docs/MAIL_SYNC.md) ([#72](https://github.com/chohle/chohle/issues/72)) ([08db0d4](https://github.com/chohle/chohle/commit/08db0d4c7289f977ac292c586c3d096fc7e4db32))
* set the due date on an invoice draft and save it to send later ([#146](https://github.com/chohle/chohle/issues/146)) ([8ac837c](https://github.com/chohle/chohle/commit/8ac837c79fe36730c637f6231787c26e2bd72feb))
* sign-in with Google or Microsoft, switched on in .env ([#136](https://github.com/chohle/chohle/issues/136)) ([b477cbe](https://github.com/chohle/chohle/commit/b477cbe020d51ca05ec4fb664761468221b3a574))
* signed-in devices with sign out everywhere, and an email on a sign-in from a new device ([#132](https://github.com/chohle/chohle/issues/132)) ([7805a3a](https://github.com/chohle/chohle/commit/7805a3a20fc63caa8f73e853257089cd5b6c3a6a))
* **tax-export:** cleaner PDF report, chronological CSV journal, receipts per vendor ([#85](https://github.com/chohle/chohle/issues/85)) ([e401ffd](https://github.com/chohle/chohle/commit/e401ffd740c58ec692769662caa6b1f0c4697e7f))
* **tax-export:** package card, receipt progress with waivers, category breakdown ([#84](https://github.com/chohle/chohle/issues/84)) ([ec381a2](https://github.com/chohle/chohle/commit/ec381a2385afcf1a35ca30aa5a32dbec542052bc))
* team workspace with invited users, admin and member roles ([#127](https://github.com/chohle/chohle/issues/127)) ([b4caff3](https://github.com/chohle/chohle/commit/b4caff331f2cb8f3cf7e0aee46a6f33c3bcb17da))
* the admin account is created with a command, and company mode is a server setting ([#130](https://github.com/chohle/chohle/issues/130)) ([3812d67](https://github.com/chohle/chohle/commit/3812d67c6f560b47f220244820d118c82b760339))
* two-factor sign-in with an authenticator app ([#128](https://github.com/chohle/chohle/issues/128)) ([c73a584](https://github.com/chohle/chohle/commit/c73a584e25eb2cd811fc51ab6834a10910bde05d))


#### Bug Fixes

* admin command refuses a piped password that spans two lines ([#139](https://github.com/chohle/chohle/issues/139)) ([a0e31ad](https://github.com/chohle/chohle/commit/a0e31ad17d51ed6116c5a8163cea505849a54f27))
* **auth:** the session secret is now NUXT_APP_SECRET; the Docker image still accepts NUXT_SESSION_PASSWORD, everyone is signed out once (see docs/HOSTING.md) ([48b3a77](https://github.com/chohle/chohle/commit/48b3a7740d2071903af30c9c699ed6742ad7740c))
* close demo reset path traversal, paginate invoice and quote PDFs, and other audit findings ([#120](https://github.com/chohle/chohle/issues/120)) ([647ffc7](https://github.com/chohle/chohle/commit/647ffc7544d973a199cb5088747492e967b9a24e))
* **deps:** update nodemailer, nuxt, @tiptap/core and vitest to releases with security fixes ([#71](https://github.com/chohle/chohle/issues/71)) ([e5c5fee](https://github.com/chohle/chohle/commit/e5c5feed2f69b45a6909abcb77d7751596123865))
* **deps:** update nuxt, vite, vue-i18n, fast-xml-parser, nodemailer, undici, node-forge and tar to releases with security fixes ([48b3a77](https://github.com/chohle/chohle/commit/48b3a7740d2071903af30c9c699ed6742ad7740c))
* harden demo mode, email handling and the Docker image; close remaining audit findings ([#121](https://github.com/chohle/chohle/issues/121)) ([6ff0b1a](https://github.com/chohle/chohle/commit/6ff0b1ae63095b1245e2a89432323996bf40dda3))
* History and signed-in devices show times in the viewer's time zone from the first paint ([#142](https://github.com/chohle/chohle/issues/142)) ([d73b549](https://github.com/chohle/chohle/commit/d73b5495918d837fcf205f3adc466a0898495a5c))
* History sits in its own Administration section of the sidebar ([#138](https://github.com/chohle/chohle/issues/138)) ([6257cbd](https://github.com/chohle/chohle/commit/6257cbd065711fc731761d55c15f6e256035bbed))
* invoice and quote PDFs print the currency once on the total lines ([#140](https://github.com/chohle/chohle/issues/140)) ([57b666b](https://github.com/chohle/chohle/commit/57b666b0c5dc29fc17eff9d83b71286f6eaea606))
* invoice lines stay on one row, and incoming messages are solid grey ([#148](https://github.com/chohle/chohle/issues/148)) ([2490ab3](https://github.com/chohle/chohle/commit/2490ab302523660bcdba821a456608d28685bead))
* **invoices:** keep the QR-bill SVG out of the print page's SSR payload ([#82](https://github.com/chohle/chohle/issues/82)) ([23422b6](https://github.com/chohle/chohle/commit/23422b60791787f5f98c60717ab62070ae58e319))
* MWST and totals are exact to the Rappen instead of rounded to 5 Rappen ([#141](https://github.com/chohle/chohle/issues/141)) ([92d1439](https://github.com/chohle/chohle/commit/92d14395ca61342aa65cb820f06639fd1f45fe34))
* report invoice and quote totals to assistants, drop the blame-ignore file ([#124](https://github.com/chohle/chohle/issues/124)) ([6323d4e](https://github.com/chohle/chohle/commit/6323d4ef05fe0cfc30e5c6051535ca13253e8598))
* restore invoice and quote PDFs after the Nuxt update, harden auth, sessions and email rendering ([#116](https://github.com/chohle/chohle/issues/116)) ([d62a85d](https://github.com/chohle/chohle/commit/d62a85d305847bb887a08e1d917a6ada6d4b70c1))
* say why an email could not be sent, and show not-found for missing records ([#126](https://github.com/chohle/chohle/issues/126)) ([4b86ac9](https://github.com/chohle/chohle/commit/4b86ac917d8ffccbd0bd1621cfec69d98fb6c0b5))
* switches fill their box on phones, and the phone navigation is grey and square ([#152](https://github.com/chohle/chohle/issues/152)) ([663fc93](https://github.com/chohle/chohle/commit/663fc9399f9acfc2fffbf21dddce5ea2582649e3))
* the pipeline board shows stage names in full, fits wider phones and drags more steadily ([#150](https://github.com/chohle/chohle/issues/150)) ([8e6484f](https://github.com/chohle/chohle/commit/8e6484f0baf284e2becf1d42b3b3f9eeec562c3d))


#### Refactoring

* audit cleanup, dead code removal, and config fixes ([#50](https://github.com/chohle/chohle/issues/50)) ([a091cdb](https://github.com/chohle/chohle/commit/a091cdb5ca144ae540154a6e5f91efc5a82e7338))
* settings tabs, editor and stage lists each live in one place; unused styles removed ([#129](https://github.com/chohle/chohle/issues/129)) ([228e500](https://github.com/chohle/chohle/commit/228e500aecdf589b20100f6f0f29fa9ea09ab56c))


#### Documentation

* README and docs describe chohle for one person or a company ([#151](https://github.com/chohle/chohle/issues/151)) ([86c04b0](https://github.com/chohle/chohle/commit/86c04b0debf9d29e931445ce0b2924c5c87ccde5))


#### Build

* **deps:** update better-sqlite3 to v13 and isomorphic-dompurify to v4, Node.js 22.22+ or 24.15+ is now required outside Docker ([#71](https://github.com/chohle/chohle/issues/71)) ([e5c5fee](https://github.com/chohle/chohle/commit/e5c5feed2f69b45a6909abcb77d7751596123865))
* **docker:** the image and CI now run on Node.js 26 ([88c54c7](https://github.com/chohle/chohle/commit/88c54c7099f10c34b9d6256b858b14c7c40ee464))

</details>

## 0.0.1 (2026-06-25)


### Features

* **activity:** activity feed page with filters ([#7](https://github.com/chohle/chohle/issues/7)) ([9b5af89](https://github.com/chohle/chohle/commit/9b5af8999c396e8e57151f3e1c7596a4e0df0b70))
* add logo uploads for billing and customers ([f16e7bf](https://github.com/chohle/chohle/commit/f16e7bfdbee389f897ea3d4213e1a7458994de2d))
* **api:** add /api/search endpoint ([496a3e5](https://github.com/chohle/chohle/commit/496a3e54128b62f27b1b6011dcfc3bf7cd3d1b2f))
* **articles:** add optional customer scope to articles ([ad2bbb5](https://github.com/chohle/chohle/commit/ad2bbb5091a93643a8ae131ab3f374ae0ab8cbe3))
* **articles:** add reusable line items ([2a90bad](https://github.com/chohle/chohle/commit/2a90bad342072d4ccd7c55dd9b7e79f30a662e16))
* **articles:** scope global list and add customer article endpoints ([4bf5af9](https://github.com/chohle/chohle/commit/4bf5af911ce4d0d8a9511461511fa0e03a063898))
* **articles:** toggle MWST per article ([f3a8b8b](https://github.com/chohle/chohle/commit/f3a8b8bc97dd64195b572ab0ab63e44a9d85b554))
* **articles:** use per-customer articles instead of rate overrides ([f5a5ea6](https://github.com/chohle/chohle/commit/f5a5ea65c5c4d63ea6ba056d653d85682db650d9))
* **assistant:** optional local-LLM assistant (read, draft/edit with approval) ([#19](https://github.com/chohle/chohle/issues/19)) ([22f6e96](https://github.com/chohle/chohle/commit/22f6e960b8e2d7b59f066c0f8cfac4d975fb356a))
* **auth:** add password change on the profile page ([019305f](https://github.com/chohle/chohle/commit/019305f4d6c1304b265727028a4165f71caf0419))
* **auth:** inline validation on login and profile forms ([469cdcd](https://github.com/chohle/chohle/commit/469cdcdfb1e3c61663561af234a294c809f51563))
* automate releases and publish versioned Docker images ([#36](https://github.com/chohle/chohle/issues/36)) ([e6b6640](https://github.com/chohle/chohle/commit/e6b6640708c39a6ca9a05022322a716c31439020))
* **banking:** camt.053 bank reconciliation with auto-paid matching + EBICS onboarding ([#8](https://github.com/chohle/chohle/issues/8)) ([9f8d8bd](https://github.com/chohle/chohle/commit/9f8d8bdb22e487603a0ca6e89560958da741adcc))
* **billing:** add a VAT-registered toggle to the sender ([39906f3](https://github.com/chohle/chohle/commit/39906f3e58f190807955a6ed208549836042d88a))
* **billing:** add sender identity ([fa9ae57](https://github.com/chohle/chohle/commit/fa9ae57c0a736d36838b87f27fa852af90781814))
* **billing:** align invoice & quote PDFs with the on-screen preview ([217d4f2](https://github.com/chohle/chohle/commit/217d4f2da7f235897980cf39d92979d162142a3f))
* **billing:** PNG-only company logo, embedded in invoice & quote PDFs ([a8ab23b](https://github.com/chohle/chohle/commit/a8ab23bb262c488b3c41ab527b7c9f96acc692f1))
* **categories:** add create, list, and delete ([51db2d1](https://github.com/chohle/chohle/commit/51db2d100f5f544abdbe0ad8ba40e3185c98f7b6))
* **categories:** redesign with slide-over and visual pickers ([2400a12](https://github.com/chohle/chohle/commit/2400a12862b82b91161e52e3ad17fc628e274a92))
* **conversations:** group thread history by subject ([e1daf1e](https://github.com/chohle/chohle/commit/e1daf1e15633c9edb69d2dc3d568283986a36656))
* **conversations:** Phase A of email sync, new /conversations page (Gmail style left list + right thread, filter All/Received/Sent, link back to project) on existing project_emails data; migration 0030 adds message_id capture on outbound sends (RFC 5322 threading anchor for the upcoming Outlook/Gmail/IMAP sync workers) and a mailboxes table scaffold; .email-msg styles hoisted into their own partial so both the project detail page and the Conversations page share the same look ([#14](https://github.com/chohle/chohle/issues/14)) ([aa45ed9](https://github.com/chohle/chohle/commit/aa45ed98c29197c64637142fcd6d153adc416a03))
* **conversations:** reply to received emails ([4961aab](https://github.com/chohle/chohle/commit/4961aab287500fc1762688c0dd22a8cbc5db7cd3))
* **customers:** add customer book ([7fa0616](https://github.com/chohle/chohle/commit/7fa06160e9c5fbbb4120f32bbbeac72df18364e4))
* **customers:** add detail page with per-customer rates ([bde8943](https://github.com/chohle/chohle/commit/bde8943658558296d62954149a0f59976071380f))
* **customers:** group the list by first-letter headers ([07a2777](https://github.com/chohle/chohle/commit/07a27771d41169133115024c255cfd7f59fed126))
* **dashboard:** add expected income and recurring sections ([b254930](https://github.com/chohle/chohle/commit/b254930cc94c08f140a8219b4551eadb830555c5))
* **dashboard:** add month summary ([2632858](https://github.com/chohle/chohle/commit/2632858e7c83ede91fd40e81da2098ff81283162))
* **dashboard:** add yearly cashflow chart with year picker ([c79bd8e](https://github.com/chohle/chohle/commit/c79bd8e0d64a43012bee0ee5556c49bf7419ddf1))
* **demo:** block mailbox connect/sync endpoints in demo mode ([3c873f5](https://github.com/chohle/chohle/commit/3c873f5864863a95ce4a053e59add59aeffdff4a))
* **demo:** per-session sandbox demo mode (CHOHLE_DEMO) ([560ec88](https://github.com/chohle/chohle/commit/560ec889660e7b19007f08d42be1e1e1c4e3aa60))
* **design:** editorial pass, sharp corners, stronger card borders, Customers toolbar, Add Article button moves to page head ([#12](https://github.com/chohle/chohle/issues/12)) ([dcf4697](https://github.com/chohle/chohle/commit/dcf4697b82ca451a7ef351b2a9dbd35ba4c6e92a))
* **editor:** image upload widget and link popover (no more prompts) ([fe5651e](https://github.com/chohle/chohle/commit/fe5651edda3cc62fe4930f649bff6503e666ef43))
* **editor:** upload pasted images instead of inlining base64 ([7b85c35](https://github.com/chohle/chohle/commit/7b85c35144563444d4693b3c121a2429cbbe30f1))
* **expenses:** add editing and category filter chips ([de07eed](https://github.com/chohle/chohle/commit/de07eed66e9c0c4e2ca7c6c3ce10168336cfed6e))
* **expenses:** add expense tracking with month filter ([a9defaf](https://github.com/chohle/chohle/commit/a9defaf6ccb5ebc957e898c4ec7a3ceed9c29fa3))
* **expenses:** add receipt uploads ([32d0059](https://github.com/chohle/chohle/commit/32d0059c175b912781a4247841ebc969c10ca474))
* **forms:** inline validation with errors under the fields ([0864e32](https://github.com/chohle/chohle/commit/0864e322ad9e1498c25d6986675abe1e64007509))
* **forms:** require positive amounts and prices ([1ed6dcb](https://github.com/chohle/chohle/commit/1ed6dcb6a9066c11656bf737901a612dc74902eb))
* **i18n:** add German, French, Italian and English localization ([#2](https://github.com/chohle/chohle/issues/2)) ([b7c9891](https://github.com/chohle/chohle/commit/b7c9891735d9e6141242a110e225561631f86b8a))
* **income:** add payout engine ([7d7cfe8](https://github.com/chohle/chohle/commit/7d7cfe8aec5772116724ef60fb43becbf5814c9e))
* **income:** cache cantonal holidays from OpenHolidays ([9d0cee8](https://github.com/chohle/chohle/commit/9d0cee86ee4a4bf47ac89e33c249d8efa9d97988))
* **income:** compute pay dates in overview ([c62f2dc](https://github.com/chohle/chohle/commit/c62f2dc72705d0bc2ceed0534313773757154ed0))
* **income:** manage income sources ([f63deaf](https://github.com/chohle/chohle/commit/f63deaf43251f4d727b5b5ec08372f65ffa6c144))
* **income:** mark payments received and wire into dashboard ([5559d84](https://github.com/chohle/chohle/commit/5559d84d1083b38b16e7ac96dc43195771caf7b9))
* **invoices:** add a global invoices overview ([41582d6](https://github.com/chohle/chohle/commit/41582d6e31c5caf367470637ae6569d567cadcb6))
* **invoices:** add invoice data and totals engine ([4f90f3b](https://github.com/chohle/chohle/commit/4f90f3b51b758d4bfdf7c52469d7c7a356031268))
* **invoices:** add invoice editor ([eb1c2bb](https://github.com/chohle/chohle/commit/eb1c2bb4bfd25b1ba2aec801d67791ebc1f17dca))
* **invoices:** add print and PDF preview page ([53e4001](https://github.com/chohle/chohle/commit/53e4001f422019ee956b26dbe16ec082cf44338d))
* **invoices:** add Swiss QR-bill ([f3757a8](https://github.com/chohle/chohle/commit/f3757a82987a780cbd128877bd0d181eb3f02c4d))
* **invoices:** compose the email body in a rich editor, send as HTML ([59d1f55](https://github.com/chohle/chohle/commit/59d1f551f03e459c467e6352e38e10a6d3325cd0))
* **invoices:** count paid invoices as income on the dashboard ([6cd0e06](https://github.com/chohle/chohle/commit/6cd0e06ebc0c20248025aadd58d7175699010006))
* **invoices:** email the invoice with a PDF attachment ([6cab9f6](https://github.com/chohle/chohle/commit/6cab9f6d0a63ef9b1c0faf415885cbd1bc6f947b))
* **invoices:** full rich-text toolbar for the email editor ([9d21953](https://github.com/chohle/chohle/commit/9d21953a7f2b53391e9ad6ac3e66ea73617a47c1))
* **invoices:** global overview and paid-invoice income ([dbf5a21](https://github.com/chohle/chohle/commit/dbf5a216a2c00bc71570e090e002f92aab2fa9b4))
* **invoices:** guide invoices through a Draft/Send/Paid stepper ([b022807](https://github.com/chohle/chohle/commit/b0228076df2f9bd13fb5b241e17b02f97a00d719))
* **invoices:** persist the wizard step so drafts resume on Send ([8766987](https://github.com/chohle/chohle/commit/876698729397c40e7ed246e5978a921706e778e2))
* **invoices:** skip MWST when the sender is not VAT-registered ([661d940](https://github.com/chohle/chohle/commit/661d940b605c3e89ae33afe0ea4d6f457c652472))
* **invoices:** validate line items before leaving the Draft step ([f51f9d4](https://github.com/chohle/chohle/commit/f51f9d42482be1d0a8473f0b439011613199b4df))
* **invoices:** warn before leaving the editor with unsaved changes ([74824e2](https://github.com/chohle/chohle/commit/74824e2e9f8ed6464208c48ea0d9add4bcae5f4a))
* **mail-sync:** connect any IMAP mailbox (Proton, Fastmail, iCloud, custom) ([#17](https://github.com/chohle/chohle/issues/17)) ([919d3c1](https://github.com/chohle/chohle/commit/919d3c1dcb739dd9343d8482c50abfdecdced5c7))
* **mail-sync:** connect Gmail via OAuth and sync inbound replies ([#16](https://github.com/chohle/chohle/issues/16)) ([62f7f0e](https://github.com/chohle/chohle/commit/62f7f0ed9e8044d7cbd5bc57ad7d0ad69112c1df))
* **mail-sync:** connect Outlook via OAuth and sync inbound replies into project threads ([#15](https://github.com/chohle/chohle/issues/15)) ([866b3c0](https://github.com/chohle/chohle/commit/866b3c0a8036ed080297f2c8e6c0af0923d865b4))
* **mail-sync:** harden inbound conversation threading ([66a2b9c](https://github.com/chohle/chohle/commit/66a2b9cffd5193625388555e951beb39486a4f4c))
* **mail-sync:** triage queue for unmatched inbound (backend) ([64a6723](https://github.com/chohle/chohle/commit/64a67238494b31606be034793cf6bd0f2d704a86))
* **mail-sync:** triage queue UI + sidebar badge ([09ab6ee](https://github.com/chohle/chohle/commit/09ab6eea0a84a8fa9dea1da036a297fd533c1cf4))
* **mail:** authenticated SMTP sending + From-domain guard ([c024c8d](https://github.com/chohle/chohle/commit/c024c8d03a94a17b7eaf67394866b4cfdb77d9d7))
* **mail:** one branded email template with hosted logo + responsive images ([b4ab519](https://github.com/chohle/chohle/commit/b4ab519807c7c790cdfd4da66cd73d619d56ed7f))
* **mail:** signature manager | create, choose, preview ([da22a2c](https://github.com/chohle/chohle/commit/da22a2c1408f1a53adc5f69045d4e74a3cec81e3))
* **mail:** signature picker + send preview on invoice/quote/project sends ([9c31ef1](https://github.com/chohle/chohle/commit/9c31ef1e3d60542783f4c6f017ea4abb93f11b10))
* **payments:** add /payments page combining invoice + salary receipts ([f8a3401](https://github.com/chohle/chohle/commit/f8a340178b320998c1a5d153b54286959c899bd3))
* **pipeline:** English URLs and open-project from conversations ([4357540](https://github.com/chohle/chohle/commit/4357540586b64efaee4490e7b4e87bacd5b65ff4))
* **pipeline:** sales + procurement kanban with deal detail and email thread ([#8](https://github.com/chohle/chohle/issues/8)) ([61b415d](https://github.com/chohle/chohle/commit/61b415d4f68aa6c3e517afd7edef81694dad9685))
* **pipeline:** tab the project detail page + chat-style conversation thread ([7bd243b](https://github.com/chohle/chohle/commit/7bd243b9525b6ac35cf5f6513883d1d72454ed04))
* **projects:** reframe pipeline around Projects, make Project the central entity that owns its invoices and emails ([#13](https://github.com/chohle/chohle/issues/13)) ([e634c48](https://github.com/chohle/chohle/commit/e634c48df5e9f676b9646023f81d6a030c59b03c))
* **quotes:** Offerten / Devis / Offerte with one click convert to invoice ([#20](https://github.com/chohle/chohle/issues/20)) ([89cc6ec](https://github.com/chohle/chohle/commit/89cc6ecbb11f941890a813f88cc12c4f0a6718c9))
* **quotes:** rich documents, free-text articles & reference links on offers ([#10](https://github.com/chohle/chohle/issues/10)) ([bd177ca](https://github.com/chohle/chohle/commit/bd177cadf8ead9ec41d1aff38e56c7ad6be972dc))
* **reminders:** overdue payment reminders (Mahnungen) with three escalation levels ([#19](https://github.com/chohle/chohle/issues/19)) ([2d9adb5](https://github.com/chohle/chohle/commit/2d9adb5c51091fae1692337e28b343c251fbf659))
* **search:** scoped command palette with editorial layout and Deals as a source ([#10](https://github.com/chohle/chohle/issues/10)) ([b9e5fca](https://github.com/chohle/chohle/commit/b9e5fca8316cbb003bca8323f6c552b796087248))
* **settings:** add a configurable email template (rich editor) ([c6e2d36](https://github.com/chohle/chohle/commit/c6e2d363c85da622d70d7e63d8bb516be73697b5))
* **settings:** add appearance and data settings ([24e9fdc](https://github.com/chohle/chohle/commit/24e9fdc98a72c94983a96a5f2d6ac254b5327080))
* **settings:** split into General/Email tabs with a resizable editor ([4059501](https://github.com/chohle/chohle/commit/40595010751844df8f006db3516d30479ec9c436))
* surface fetch failures with a retry state instead of empty data ([#31](https://github.com/chohle/chohle/issues/31)) ([64f8202](https://github.com/chohle/chohle/commit/64f8202b33153edf31b8ab429717c41d4784dd9f))
* tag the first public release ([#40](https://github.com/chohle/chohle/issues/40)) ([f0210ce](https://github.com/chohle/chohle/commit/f0210ceb6f05de779c2011ee862035289c18cc48))
* **tax-export:** year-end Swiss tax bundle (Erfolgsrechnung + receipts + CSV) ([#20](https://github.com/chohle/chohle/issues/20)) ([8838609](https://github.com/chohle/chohle/commit/88386093786884ca6ef72f813f567ea54b5a3744))
* **theme:** drop the warm theme, keep only light and dark ([e5ecfdd](https://github.com/chohle/chohle/commit/e5ecfddbad5b17f5c306c6f6eb50508fb7fe73e9))
* **ui:** add Cmd+K global search palette ([6bc28f5](https://github.com/chohle/chohle/commit/6bc28f59dcee8fc75ab16a0381c67cb8a50c5c82))
* **ui:** add friendly 404 / error page ([96e709c](https://github.com/chohle/chohle/commit/96e709c22560fab75556ea23297f1252d289ebb1))
* **ui:** add primary CTA to each list's empty state ([92ef19c](https://github.com/chohle/chohle/commit/92ef19cfcb3d7c3d501e895abf09ab1dd9b0a557))
* **ui:** add sidebar user menu ([ae379a0](https://github.com/chohle/chohle/commit/ae379a05669d988dae995be7f492755e45096266))
* **ui:** confirm before destructive deletes ([871aaa4](https://github.com/chohle/chohle/commit/871aaa4af30df9814f362dbe634627617a77cf04))
* **ui:** consistent design system and UI polish across the app ([#1](https://github.com/chohle/chohle/issues/1)) ([7d3b66c](https://github.com/chohle/chohle/commit/7d3b66ca6cf57043c1bf40b027c1e766dfc6980c))
* **ui:** editorial mono redesign, SCSS architecture, mobile shell ([#6](https://github.com/chohle/chohle/issues/6)) ([8755e1d](https://github.com/chohle/chohle/commit/8755e1dc18ee4d588c87e8592f8c61c9e2ea8335))
* **ui:** per-page browser titles (chohle | &lt;page&gt;) ([f28d472](https://github.com/chohle/chohle/commit/f28d472ccfb0d29eafde483a28ebbaaf599f9616))
* **ui:** responsive dashboard shell ([55dddac](https://github.com/chohle/chohle/commit/55dddac90f8a333a0f41584ea76eee1bad8e9a3c))
* **ui:** responsive tables and empty states ([5c3f972](https://github.com/chohle/chohle/commit/5c3f972cc6faf01a2baef8a5990b396e86d5e225))
* **ui:** use the batze logo as the brand ([188202b](https://github.com/chohle/chohle/commit/188202b5769a21ccc960ec606971335b864cbb66))


### Bug Fixes

* clear TypeScript errors and gate CI on nuxt typecheck ([#30](https://github.com/chohle/chohle/issues/30)) ([cd594f1](https://github.com/chohle/chohle/commit/cd594f14ea48d88c05bbff1216af7a0bfb2dd578))
* **customers:** move New invoice button into the Invoices tab ([#3](https://github.com/chohle/chohle/issues/3)) ([f5e737c](https://github.com/chohle/chohle/commit/f5e737c5ab581c3d68e3bdda895e92f6d36e347b))
* **deps:** force esbuild &gt;= 0.28.1 to patch dev-server path traversal ([#34](https://github.com/chohle/chohle/issues/34)) ([7cdb253](https://github.com/chohle/chohle/commit/7cdb2532434db7c1cca2a9ae66a552737f944913))
* **dev:** make Mailpit reachable from host and container dev ([9ce0644](https://github.com/chohle/chohle/commit/9ce0644efdd1fa583df1e0a81ec3008c71992e0a))
* **editor:** make the tall compose editor clickable across its whole area ([272189b](https://github.com/chohle/chohle/commit/272189b8a7f1dfce4d0270544bd5d4209bd8caa1))
* **forms:** drop native min on validated amount/price inputs ([cba3774](https://github.com/chohle/chohle/commit/cba377422edadfb085dbb32b98e4a9d931dcf760))
* **forms:** unify validation — kill HTML5 bubbles, tighten required fields, real-time email check ([#9](https://github.com/chohle/chohle/issues/9)) ([7729292](https://github.com/chohle/chohle/commit/77292924f4af18bd945a7ebe52a8a7ec6989f8b5))
* **i18n:** drop the removed lazy option from i18n config ([036a0db](https://github.com/chohle/chohle/commit/036a0dbf3b29d3e23ac7078c0940d060d3a22ff4))
* **imap:** correct imapflow option names and tighten types ([dbb5ea5](https://github.com/chohle/chohle/commit/dbb5ea5e9c0e7bef1ad5aabb0a43815d8ae18b89))
* **invoices:** create new invoices blank, not auto-filled ([ebf403e](https://github.com/chohle/chohle/commit/ebf403eca2579155f493e8d2012837f1d6219493))
* **invoices:** drive the stepper with the buttons, not clickable steps ([b10c81d](https://github.com/chohle/chohle/commit/b10c81da0f38dcdf2c5e06eecfcf98e79bf46c2f))
* **invoices:** freeze the invoice total when paid for stable revenue ([546ad94](https://github.com/chohle/chohle/commit/546ad943118286cf83e4b149358432c6a1adae54))
* **invoices:** keyboard-accessible rows and batched item query ([bc02500](https://github.com/chohle/chohle/commit/bc0250026cca90758ce98931146dbcf8b134e12a))
* **invoices:** make paid-total backfill resilient to per-invoice errors ([1b4d01a](https://github.com/chohle/chohle/commit/1b4d01aa139863ea2f658aea1ea8bcea7d4ca660))
* **invoices:** move Save into the Draft step and confirm deletes ([e2c72e3](https://github.com/chohle/chohle/commit/e2c72e379cda869fab62b73383b61cb2c32d4a8f))
* **invoices:** reject non-number/string article ids ([73b7afd](https://github.com/chohle/chohle/commit/73b7afdbfe9ac0a292ef07f4b7ef57b8b0491810))
* **invoices:** store NULL for rows without an article ([1d40bcc](https://github.com/chohle/chohle/commit/1d40bccb829159e3f137f238a30c6ab1dfc07a12))
* **invoices:** tidy print table, show sender logo, widen editor rows ([e4369dc](https://github.com/chohle/chohle/commit/e4369dc30e0e7cadf681f0ac241d03073e867e21))
* **mail-sync:** don't set doSTARTTLS alongside implicit TLS ([a4ddd62](https://github.com/chohle/chohle/commit/a4ddd62561e95fb8cea7a7a577e95e97e504c3a2))
* **mobile:** keep the detail tabs inside the viewport ([#7](https://github.com/chohle/chohle/issues/7)) ([8621ab4](https://github.com/chohle/chohle/commit/8621ab454898463e8fc57101ee8381d73e97fed7))
* **quotes:** defer the expired check to avoid a hydration mismatch ([ae0ce87](https://github.com/chohle/chohle/commit/ae0ce877b749e77399cb200e276b229efff100d3))
* **quotes:** type the new-quote customer ref as number | undefined ([36d360c](https://github.com/chohle/chohle/commit/36d360c3bb2a0d88e91b56df13c6e76861d7ecc8))
* **security:** avoid double-unescaping in htmlToText ([#35](https://github.com/chohle/chohle/issues/35)) ([7a81d4a](https://github.com/chohle/chohle/commit/7a81d4a5a031c648e29ed4032f4af0e841ad7789))
* **security:** block private/loopback IMAP hosts (SSRF guard) ([11c74ba](https://github.com/chohle/chohle/commit/11c74ba29897592f8477011db72c681875d9f1e5))
* **security:** don't allow SVG logo uploads served same-origin ([e682589](https://github.com/chohle/chohle/commit/e6825897bc877f7893456e3b36eadeaee61f5b7b))
* **security:** require TLS for IMAP so credentials never go cleartext ([212b028](https://github.com/chohle/chohle/commit/212b028cd9f8b6874978977d96818956ad41826a))
* **security:** resolve CodeQL code-scanning alerts ([#5](https://github.com/chohle/chohle/issues/5)) ([3d93c8f](https://github.com/chohle/chohle/commit/3d93c8f230553272fcd89c8da87eaf05b1032579))
* **security:** sanitize reminder preview HTML before v-html ([fa8a88d](https://github.com/chohle/chohle/commit/fa8a88d075863e13217411e75a2a783ee918e79e))
* **seed:** respect DATABASE_PATH so the seed hits the db the app reads ([58aca64](https://github.com/chohle/chohle/commit/58aca642b189cd8da767ecc95a71c57e4fa0a141))
* **sidebar:** improve drawer spacing on mobile ([96d98fb](https://github.com/chohle/chohle/commit/96d98fbeab9f4550c132ba0f9b3ead481ddc2b6d))
* **sidebar:** render correct collapse state during SSR ([b32ea54](https://github.com/chohle/chohle/commit/b32ea54c0d28ad33dbfffce9054a53c34cdacb17))
* **ssr:** resolve hydration mismatches (triage badge, topbar date, greeting) ([#4](https://github.com/chohle/chohle/issues/4)) ([1f8e82c](https://github.com/chohle/chohle/commit/1f8e82c9fb1bd0dfe3004f769a0c533a9562ab9f))
* **theme:** own the .dark class so data-theme is the single source of truth ([877b6ae](https://github.com/chohle/chohle/commit/877b6ae7d38c1495e82a475fa4dc98bbc689421a))
* **theme:** stop Nuxt UI components following the OS color scheme ([42ff969](https://github.com/chohle/chohle/commit/42ff969d32f3867243f79518a600e17d71281be5))
* **types:** align CategoryList category type with its parent ([cdb41d3](https://github.com/chohle/chohle/commit/cdb41d35cf92833734fd19cc9cbb1d2949da9f28))
* **types:** annotate tiptap addNodeView return type ([cdf3422](https://github.com/chohle/chohle/commit/cdf3422ab786f5c3e647f9ef12f5f922c3a490f3))
* **types:** assert date tuples from split to satisfy noUncheckedIndexedAccess ([0518413](https://github.com/chohle/chohle/commit/0518413f688e8c20b9eeb2281af72109b39ac812))
* **types:** bind the article select to its numeric value ([0096051](https://github.com/chohle/chohle/commit/0096051dc6d65670cccb4cde99da1f3c7bc34772))
* **types:** carry locale on the auth session user ([5f66b68](https://github.com/chohle/chohle/commit/5f66b686fc17b7579980e0e788a9c6ac37eb034c))
* **types:** concrete catalog type and guarded columns in invoice PDF ([06ddcf0](https://github.com/chohle/chohle/commit/06ddcf044e3bfd15228058e7f633a9d165c74c13))
* **types:** narrow customer language to a locale in invoice documents ([01eb465](https://github.com/chohle/chohle/commit/01eb4650e088807451d0a2b55d7eef3eb818f10b))
* **types:** use a literal status-to-color map for invoice badges ([e23a291](https://github.com/chohle/chohle/commit/e23a291074d1aa0e49ecf2d4e64f62f4ee3b5d35))
* **types:** validate customer locale before loading messages ([898b561](https://github.com/chohle/chohle/commit/898b56125809e9ce67316bf46bb0a3c267dd5a52))
* **ui:** proper clickable-row hover on articles, quotes, customer projects ([b69354d](https://github.com/chohle/chohle/commit/b69354da4f9d62d1d47a5920eb9177cf6dfd7b06))
* **ui:** stack page headers on mobile ([bc4dc4f](https://github.com/chohle/chohle/commit/bc4dc4f4297599f5d5eee38b1b977de01758f976))


### Refactoring

* **customers:** open create/edit in a right slide-over ([79670a8](https://github.com/chohle/chohle/commit/79670a83ad3df20ec15521832e5ed4a6bea6677b))
* **i18n:** move locales into shared/i18n ([#11](https://github.com/chohle/chohle/issues/11)) ([769a840](https://github.com/chohle/chohle/commit/769a840185ad62b86ffde9221ec153c1808da7b8))
* **scss:** move remaining Vue style blocks into scss partials ([#9](https://github.com/chohle/chohle/issues/9)) ([f08c048](https://github.com/chohle/chohle/commit/f08c048608b6dc0cca87b0ac997a0bfa28f53e8c))
* **ui:** open income, article, expense create/edit in slide-overs ([6cb3262](https://github.com/chohle/chohle/commit/6cb3262a9b05e38eee1dbec96a9a30a6a17f739a))


### Documentation

* add contributing guide and commit convention ([1ce97c3](https://github.com/chohle/chohle/commit/1ce97c33912804e941436c682db04ba6e5655fb6))
* add per-feature docs folder, quick start & tech stack pages, and clean up the README ([#28](https://github.com/chohle/chohle/issues/28)) ([187a316](https://github.com/chohle/chohle/commit/187a316953789711e2cd89d01cca7f815034b641))
* local-first framing + demo/hosting guides ([38b86b4](https://github.com/chohle/chohle/commit/38b86b4d6320f2c440866be077e2d274136d8e16))
* **mail:** clarify Mailpit-in-Docker, genericize provider name ([a844c38](https://github.com/chohle/chohle/commit/a844c38e671d1f010ff5e2eed94d460ee3691550))
* **mail:** document outbound email setup ([407bd57](https://github.com/chohle/chohle/commit/407bd577ef1970bf669852c9a94a6003eba2a20b))
* note clearing .nuxt for stale dev-server errors ([2322c64](https://github.com/chohle/chohle/commit/2322c64bda7ecefc97ecfbc4fb584bd770128047))
* remove the idea spec now that the app is built ([1a12f47](https://github.com/chohle/chohle/commit/1a12f47be66223ee54d7a30f9d1a67f3d67d7522))
* rewrite readme and add development guide ([29b5084](https://github.com/chohle/chohle/commit/29b5084047664bc714998f0d33ebeda8d0c79e39))
* slim the README quick start and clarify first-run setup ([#32](https://github.com/chohle/chohle/issues/32)) ([9e3e548](https://github.com/chohle/chohle/commit/9e3e548fd1f657ea4c036f5063412db6a85ab48d))
* slim the README tech stack to a link ([#33](https://github.com/chohle/chohle/issues/33)) ([5242880](https://github.com/chohle/chohle/commit/5242880782b055c5039fce720117133c746fb966))


### Build

* provision yarn via corepack instead of a committed binary ([73b9dce](https://github.com/chohle/chohle/commit/73b9dce61c581868ce48d06acdfa7732260cd0e2))
