# Letters (postal mail)

A letter to a customer, written in chohle and printed by you: the address sits
where the window of a Swiss envelope is, your logo, address and contact
details are at the top of the sheet, and the letter is kept with the customer.

You download the PDF, print it and post it. Or, with an ePost account, chohle
hands the letter to ePost, which prints and posts it for you (see
[Sending by post](#sending-by-post)).

## Where to find it

- **Sidebar -> Mail -> Letters** (route `/letters`): every letter, newest
  first.
- **Settings -> Letter templates** (admins): write, change and delete
  templates.
- **Customer -> Letters**: the letters to that customer, and **New letter**.

## Writing a letter

**New letter** asks for the customer and opens the editor with a draft:

| Field     | Comes from                                                       |
| --------- | ---------------------------------------------------------------- |
| Recipient | The customer's name, contact person and address. Editable.       |
| Language  | The customer's language. It decides how the date is written.     |
| Date      | Today.                                                           |
| Closing   | The usual closing in that language ("Freundliche Grüsse").       |
| Envelope  | C5 (the sheet folded once; a fold mark is printed) or C4 (flat). |
| Window    | Left or right. The letterhead moves to the other side.           |

The recipient is copied onto the letter. Changing it there does not change the
customer, and changing the customer later does not change the letter.

The preview beside the form is the real PDF and follows what you type.

Below the closing the PDF leaves room for a signature by hand, then prints the
name from your [business profile](business-profile.md). If the business
profile has a **Signature for letters** (a PNG, uploaded by an admin), the
letter shows **Print the signature from the business profile**: tick it and
the picture is printed in that room. That is what a letter sent through ePost
needs, since nobody signs it by hand.

Under the recipient the editor says what the address block seems to lack: fewer
than three lines, no postcode with a place on the last line, or more than six
lines. It checks the form only, not whether the address exists, and never
stops you from finishing.

If another letter with the same recipient, subject and text exists, the letter
says so with a link to it, and **Finish letter** repeats it before you confirm.

## Draft and finished

A draft can be changed and deleted. **Finish letter** stores the PDF as it is
at that moment. A finished letter cannot be changed any more: it is the record
of what went out, also after the logo, your address or the customer change.
**Download PDF** always returns that stored file.

An admin can delete a finished letter, for example one written to try things
out. The stored PDF goes with it. Two limits:

- A letter that was handed to ePost stays. One that ePost refused can go.
- Deleting a finished payment reminder takes the reminder back: the invoice
  counts one reminder less and the next one is that level again. If a later
  reminder was sent after it, delete that one first.

## Payment reminders

**Invoicing -> Reminders -> By letter** starts a letter from the reminder
template. The invoice with its QR-bill follows the letter in the same PDF, and
finishing the letter records the reminder. See
[Reminders](reminders.md#by-letter).

## Sending by post

> **Work in progress.** This is built against ePost's published API and was
> tried against a stand-in server only. No letter has gone through ePost yet,
> on its test system or the real one. If you have an ePost company account,
> try it on the test system first and report what you see.

ePost (ePost Service AG, the letter service of Swiss Post) prints a letter,
puts it in an envelope and posts it. **ePost bills every letter** to your
ePost account. Before you confirm, the dialog shows the price ePost quotes for
this letter and postage.

Set it up once:

1. Open a company account at [app.epost.ch](https://app.epost.ch) and add
   **SmartSend**. ePost confirms your address by post first.
2. Under **User -> Public API key management**, create a key with the role
   **SmartSend**.
3. Set `NUXT_EPOST_API_KEY` to that key and restart chohle.

A finished letter then shows **Send by post** to an admin. You choose A Mail,
B Mail or Registered and confirm. chohle sends the stored PDF, the recipient's
address, the envelope size and the window side to ePost, on paper only. The
letter then shows when it was sent and its status; **Check status** asks ePost
again. A letter goes out once; one that ePost refused can be sent again.

If the handover ends without an answer (a timeout, or the server stopped in
between), chohle cannot know whether ePost has the letter. It then stays
blocked and says so. Look in your ePost account: if the letter is not there,
**Not at ePost: release** frees it to be sent again.

Before the first real letter:

- Send one to yourself. ePost prints nothing on its test system
  (`NUXT_EPOST_BASE_URL=https://api-test.klara-epost.tech`, with a key from an
  account there), so only a real letter shows how it arrives.
- If ePost refuses a letter, the letter shows ePost's reason and can be sent
  again.

Members and the accountant do not see the button. A public demo cannot send.

## Templates

A template holds a subject, a text and a closing under a name. Write one under
**Settings -> Letter templates**, or use **Save as template** in the letter
editor. Applying a template to a draft fills these in and replaces:

| Placeholder  | Becomes                                      |
| ------------ | -------------------------------------------- |
| `{customer}` | The customer's name                          |
| `{contact}`  | The contact person, else the customer's name |
| `{date}`     | The letter's date                            |
| `{sender}`   | Your name or company                         |

The text stays editable afterwards. Templates are written, changed and deleted
under **Settings -> Letter templates**.

## The window position

The recipient is printed inside the address field that ePost, the letter
service of Swiss Post, documents for A4 letters: 64 × 30 mm, 52 mm from the
top, 20 mm from the left edge for a left window and 117 mm for a right one. An
address that does not fit is set in smaller type. Envelopes differ: print one
letter and hold it against your envelope before sending a batch.

## Who may do what

In company mode admins and members write letters; the accountant can read them
and open the PDF. See [team](team.md).

## How it is built

- Tables `letters` and `letter_templates` (migration `0060_letters`). The PDF
  of a finished letter is stored in the `pdf` column.
- The PDF is a PDF/A-2b with the Geist typeface embedded
  (`server/assets/fonts`, SIL Open Font License), which is what ePost asks for.
- `server/utils/letterPdf.ts` draws the sheet, `server/utils/letter.ts` checks
  the input, `shared/utils/letter.ts` builds the address and fills templates.
- Endpoints under `/api/letters` and `/api/letter-templates`.
- Migration `0066_letter_signature` adds `sender.signature_path` and
  `letters.signature`. The picture is served to admins only
  (`/api/sender/signature`).
- A reminder letter carries `invoice_id` and `reminder_level` (migration
  `0062_reminder_letters`). Its invoice pages are set in Liberation Sans, one of
  the typefaces the QR-bill standard allows, because a PDF/A needs its fonts
  embedded.
- `server/utils/epost.ts` talks to ePost: `POST /epost/v2/deliveries` with the
  PDF and a metadata part, `GET /epost/v2/deliveries/{id}/status` for the
  status, `POST /epost/preview/delivery-prices` for the quote. Migration `0061_letters_by_post` adds the `post_*` columns.
