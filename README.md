<div align="center">

# 💸 chohle

**A clean, self-hosted finance tool for a Swiss freelancer or a small company.**

Track what you spend (with receipts), know exactly when your money lands, manage your
customers, and bill them with proper Swiss invoices and a QR-Rechnung. Your data, your
server, no subscription.

[![CI](https://github.com/chohle/chohle/actions/workflows/ci.yml/badge.svg)](https://github.com/chohle/chohle/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/chohle/chohle?sort=semver)](https://github.com/chohle/chohle/releases)
![License](https://img.shields.io/badge/license-MIT-blue)
![Nuxt](https://img.shields.io/badge/Nuxt-4-00DC82?logo=nuxt&logoColor=white)
![Made for Switzerland](https://img.shields.io/badge/made%20for-Switzerland%20%F0%9F%87%A8%F0%9F%87%AD-red)

</div>

---

## What is chohle?

chohle (Swiss-German slang for money) is a finance app for a Swiss freelancer or a
small company. It handles the boring money admin of running a business, from "I
bought something" to "I sent the invoice and got paid", without a SaaS subscription
and without your financial data living on someone else's server.

It runs in one of two ways, and you can switch later:

- **On your own (default):** one account, nothing to manage.
- **As a company (`CHOHLE_TEAM=true`):** the admin invites colleagues. Members write
  quotes and invoices and look after customers without seeing the finances; an
  accountant can read everything and change nothing. See
  [Accounts, company mode and roles](docs/features/team.md).

One instance holds the books of one business. It is Swiss-first: CHF, MWST (8.1 %),
cantonal public holidays, and the QR-bill are first-class, not afterthoughts.

## Features

Expenses with receipts, Swiss-correct income and invoicing (MWST,
QR-bill), quotes, customers, a sales/procurement pipeline, per-project email, bank
reconciliation, year-end tax export, an optional AI assistant, and an optional MCP server
for the assistant you already use. With company mode come invitations, roles,
two-factor sign-in, sign-in with Google or Microsoft and a history of who did what.
Everything is self-hosted.

**See the full list (one page per feature) in the
[features documentation](docs/features/README.md)** or, nicely rendered, at
[chohle.ch/features](https://chohle.ch/features/).

> Want to put it online or run a public playground? See
> [Hosting](docs/HOSTING.md) and [Demo mode](docs/DEMO_MODE.md). Both are
> optional; chohle runs fine entirely on your own machine.

## Tech stack

A Nuxt 4 (Vue 3) app backed by a single SQLite file, self-hosted with Docker. The
[tech stack page](docs/TECH_STACK.md) explains every piece and why it's there.

## Quick start

chohle runs in Docker, so you don't need Node or Yarn on your host. The
[quick start guide](docs/QUICK_START.md) walks through every step: prerequisites, the
`.env` secrets, generating the session key, first launch, and login.

## Documentation

| Doc                                            | What's inside                                                |
| ---------------------------------------------- | ------------------------------------------------------------ |
| [Features](docs/features/)                     | One page per feature: invoices, quotes, reminders, tax, etc. |
| [Quick start](docs/QUICK_START.md)             | Step-by-step: run chohle locally from scratch                |
| [Tech stack](docs/TECH_STACK.md)               | What chohle is built from, and why                           |
| [Development](docs/DEVELOPMENT.md)             | Local setup, environment, database, project structure        |
| [Mail sync](docs/MAIL_SYNC.md)                 | Connecting an inbox (IMAP / Gmail / Outlook)                 |
| [Sending email](docs/SENDING_EMAIL.md)         | SMTP setup for outbound (invoices, quotes, replies)          |
| [Hosting](docs/HOSTING.md)                     | _Optional_: putting it online (VPS + Docker + Caddy)         |
| [Demo mode](docs/DEMO_MODE.md)                 | _Optional_: public per-visitor sandbox (`CHOHLE_DEMO`)       |
| [Commit convention](docs/COMMIT_CONVENTION.md) | Commit message format                                        |
| [Contributing](docs/CONTRIBUTING.md)           | How to propose and send a change                             |
| [Code of conduct](docs/CODE_OF_CONDUCT.md)     | How we treat each other                                      |
| [Security](docs/SECURITY.md)                   | Reporting a vulnerability                                    |
| [Changelog](docs/CHANGELOG.md)                 | What changed in each release                                 |
| [Upgrading](docs/UPGRADING.md)                 | What to check when moving to a newer version                 |

## Contributing

Contributions are welcome. Please read the [contributing guide](docs/CONTRIBUTING.md) and open
an issue to discuss your idea before sending a pull request.

## License

[MIT](LICENSE) © zeaiso
