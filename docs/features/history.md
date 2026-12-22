# History

**History** in the navigation is the admin's record of what happened in the
instance: who did what, when, and from which address.

## What is recorded

- **Every change**: anything added, changed, deleted, sent or synchronised, in
  every part of the app. This is recorded in one place for all requests, so a
  feature added later is covered without extra work.
- **Sign-ins and sign-outs**, with the device.
- **Failed sign-ins**, with the name that was tried. A run of these against a
  real account name means someone is guessing.
- **Refused attempts**: a member trying something only an admin may do.
- **Requests that broke or were cut off** while changing something, marked as
  such, because the change may have been saved all the same.
- **Account security**: password changed, two-factor switched on or off,
  devices signed out, an invitation used.
- **What happens outside the browser**: an assistant writing through
  [MCP](mcp.md) (with the access token's name), and the command line creating
  or resetting an admin or restoring a backup.

Looking at something is not recorded, only changing it. Requests from someone who
is not signed in are not recorded either, apart from failed sign-ins: anyone on
the internet could fill the history with them.

## What is not recorded

The content. An entry says that invoice 12 was changed, not what the amounts
were before and after; no request body, password or email text is kept. Secrets
that travel in an address, such as an invitation link, are left out.

## Reading it

Search by name, action or address, filter by user, or show only refused
attempts. An entry for a customer, invoice or quote links to the record.

Entries are kept for two years and name the user even after the account has
been removed.

## Who wrote a document

Invoices and quotes show **Created by** under their title, for documents
written after this was introduced.

## Good to know

- Only admins can open the history; for a member the page and its data are
  closed.
- The address is the one the server sees. Behind your own reverse proxy, set
  `NUXT_RATE_LIMIT_TRUSTED_PROXY_HOPS` as described in [Hosting](../HOSTING.md).
- **Activity** is a different page: a feed of business events (paid, sent,
  overdue) composed from the books themselves.
- Not available in demo mode.
- Restoring a backup brings back the history as it was in that backup, with a
  line for the restore added. A backup from before this feature has no history
  to add it to.
