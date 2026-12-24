# Mahnungen (overdue payment reminders)

chohle can send escalating reminders for overdue invoices. Three
levels per Swiss practice: **1. Mahnung**, **2. Mahnung**, **letzte
Mahnung** (1st reminder, 2nd reminder, final notice).

Each reminder generates a fresh invoice PDF from the current invoice
rows and attaches it, so any corrections since the original send
reach the customer. Subject + body come from a level specific
template you can edit per workspace.

## Where to find it

- **Sidebar → Invoicing → Reminders** opens the Mahnungen page.
- The page splits overdue invoices into two groups:
  - **Ready to send**: the next reminder level's wait window has
    elapsed; clicking **Preview** shows what the customer will see,
    and **Send reminder** in the modal fires it. **By letter** starts the
    same reminder on paper (see [By letter](#by-letter)).
  - **Waiting**: still inside the wait window or all three levels
    already sent. Each row shows when it becomes ready, or marks it
    as exhausted if there's no level left.

## How eligibility works

A reminder for level N is eligible when:

- **Level 1**: today is at least `reminder1_wait_days` after the
  invoice `due_date`.
- **Level 2**: today is at least `reminder2_wait_days` after the
  level 1 reminder's `sent_at`.
- **Level 3**: today is at least `reminder3_wait_days` after the
  level 2 reminder's `sent_at`.

Wait days are configured in **Settings → Reminders** and default to
`7 / 14 / 30`. An invoice with status `paid` or `draft` is never
eligible; only `sent` invoices with a `due_date` in the past show
up.

## Templates

**Settings → Reminders** has one card per level with three fields:

- **Wait days**: how long to wait before this level becomes
  eligible. Range 0..365.
- **Subject**: the email subject line.
- **Body**: the email body. Plain HTML works (paragraphs, line
  breaks, bold). Header and footer are added automatically when
  sending, just like the cover message template for invoices.

### Placeholders

Filled in at send time:

| Placeholder      | Replaced with                                       |
| ---------------- | --------------------------------------------------- |
| `{customer}`     | Customer name from the invoice.                     |
| `{number}`       | Invoice number.                                     |
| `{amount}`       | Invoice total in CHF, Swiss formatted (`1'250.00`). |
| `{issued}`       | Invoice issue date (`31.01.2026`).                  |
| `{due}`          | Invoice due date (`31.01.2026`).                    |
| `{days_overdue}` | Whole calendar days since the due date.             |
| `{sender}`       | Your sender name from the Billing page.             |

Identical placeholders work across all three levels; nothing stops
you from using `{days_overdue}` in level 1 either if you find it
useful.

## What gets sent

A reminder sent by email is one message:

- **From**: your sender name + email (or `no-reply@chohle.local` if
  the sender has no email set).
- **To**: the customer's email address (required).
- **Subject + body**: rendered from the level template.
- **Attachment**: the original invoice PDF, regenerated fresh so it
  always reflects the current invoice rows.

Before sending, chohle validates that your sender block has a valid
IBAN and a complete street / zip / city. That's the same gate as
the regular invoice send because the PDF needs them for the QR
slip.

## By letter

For a customer without an email address, or one who should get paper,
**By letter** opens the next reminder as a draft [letter](letters.md):
address, language and date come from the customer, subject and text from
the same level template. A sign-off at the end of the template becomes
the letter's closing, so your name is not printed twice. Everything can
be changed before it goes out.

The PDF holds the letter and, on the pages after it, the invoice with
the QR-bill.

- **Finish letter** stores the PDF and logs the reminder as sent today;
  the waiting time of the next level starts there. Print and post it the
  same day, or hand it to ePost.
- A draft does not count. Choosing **By letter** again opens the same
  draft, with the text as it was when it was started.
- Finishing is refused when the invoice was paid or deleted in the
  meantime, when the level already went out, or when the invoice's number, dates
  or amount changed since the draft was started: the letter and the
  invoice behind it must say the same. Delete the draft then, and start it again if needed.
- A finished reminder is not handed to ePost once its invoice is paid,
  deleted, changed or a draft again.

Reminders are the admin's: a member can read a reminder letter but not
start, change, finish or delete one.

## History

Every sent reminder is logged in the `invoice_reminders` table with
the level, the rendered subject + body, and the timestamp. The
Mahnungen page uses this to compute eligibility; the count of
existing reminders also drives the auto picked next level.

## Manual override

The default workflow for email is: open the Mahnungen page, find a Ready row,
click Preview, click Send. The Send endpoint auto picks the next
level based on history.

If you need to escalate immediately or resend a level, call the
endpoint directly with an explicit `level` in the body:

```sh
curl -X POST http://localhost:3000/api/invoices/42/remind \
  -H 'Content-Type: application/json' \
  -d '{"level": 2}'
```

chohle will skip the auto pick and use the level you specified.

## Not in this version

These are real Swiss SME use cases that would build on top of this
foundation but are intentionally out of scope for v1:

- **Reminder fees (Mahngebühren)**: most freelancers skip them; legally
  they only apply when explicitly agreed in the contract / AGB.
- **Auto fire on a schedule**: today reminders are manual button
  presses. A daily background worker that auto sends due reminders
  is straightforward to add on top of the existing eligibility
  check.
- **Per customer cadence overrides**: today wait days are workspace
  wide. A per customer override (e.g. a forgiving customer gets 14 /
  30 / 60 instead of 7 / 14 / 30) is a future enhancement.
