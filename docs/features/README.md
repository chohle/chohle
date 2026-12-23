# Features

The full feature set of chohle, one page per feature. For a nicely rendered version,
see [chohle.ch/features](https://chohle.ch/features/).

chohle is for one person by default and for a small company with
[company mode](team.md). It is Swiss-first: CHF, MWST (8.1 %), cantonal
public holidays, and the QR-bill are first-class, not afterthoughts.

## Money in and out

| Feature                                       | What it does                                                         |
| --------------------------------------------- | -------------------------------------------------------------------- |
| [Expenses](expenses.md)                       | Receipt uploads, categories, filters, optional per-expense Vorsteuer |
| [Income](income.md)                           | Salary and client income with automatic Swiss pay-date calculation   |
| [Bank reconciliation](bank-reconciliation.md) | camt.053 import + auto-match by QR-reference (folder / EBICS)        |

## Billing

| Feature                   | What it does                                              |
| ------------------------- | --------------------------------------------------------- |
| [Customers](customers.md) | Per-customer rates, payment terms, and document language  |
| [Articles](articles.md)   | Reusable invoice/quote line items, global or per-customer |
| [Quotes](quotes.md)       | Offerten you convert to an invoice in one click           |
| [Invoices](invoices.md)   | Correct MWST, print-ready PDF, Swiss QR-bill              |
| [Reminders](reminders.md) | Staged overdue-payment reminders (1st, 2nd, final notice) |

## Projects, mail, and money tracking

| Feature                               | What it does                                                   |
| ------------------------------------- | -------------------------------------------------------------- |
| [Projects & pipeline](projects.md)    | Track sales (Vertrieb) and procurement (Einkauf) across stages |
| [Email](email.md)                     | Per-project conversations + a triage queue for inbound mail    |
| [Letters](letters.md)                 | Postal letters to customers as a PDF for a window envelope     |
| [Email signatures](signatures.md)     | Reusable rich-HTML signatures with embedded images             |
| [Dashboard & overviews](dashboard.md) | Net, income and expenses per period; activity and payments     |

## Year-end and setup

| Feature                                                 | What it does                                                     |
| ------------------------------------------------------- | ---------------------------------------------------------------- |
| [Tax export](tax-export.md)                             | Year-end ZIP: Erfolgsrechnung + receipts + Treuhänder CSV        |
| [Business profile](business-profile.md)                 | Sender identity, banking (QR-IBAN), logo, templates, locale      |
| [AI assistant](assistant.md) _(optional)_               | Local LLM that drafts customers, invoices, and quotes            |
| [MCP server](mcp.md) _(optional)_                       | Let Claude or another MCP client work with your books            |
| [Team workspace](team.md) _(optional)_                  | Invite colleagues as admin, member or read-only accountant       |
| [Sign-in with Google or Microsoft](sso.md) _(optional)_ | The organisation's account instead of a password                 |
| [Two-factor sign-in](two-factor.md) _(optional)_        | A code from an authenticator app on top of the password          |
| [Signed-in devices](sessions.md)                        | See and end sessions; email on a sign-in from a new device       |
| [History](history.md)                                   | Who did what, when and from where; failed and refused attempts   |
| [Backups](backups.md)                                   | Nightly and pre-upgrade copies of the books, one-command restore |

> **One company per instance**: one login by default, more with the optional
> [team workspace](team.md). Everything is private and stored locally under `data/`.

For connecting an inbox and sending mail, see the setup guides at the
[docs root](../): [Mail sync](../MAIL_SYNC.md) and [Sending email](../SENDING_EMAIL.md).
