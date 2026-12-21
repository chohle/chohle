# Team workspace (optional)

chohle starts as a tool for one person. A company can switch to team mode and
invite the people it works with. One instance is one company: everyone works in
the same books.

Team mode is **off by default**. A freelancer never sees user management.

## Turning it on

1. Open **Settings > Team** and choose **As a company**.
2. Invite someone: name, email address and role.
3. They get an email with a link, open it and choose their own password. The
   link works once and for 7 days. Their login name is their email address.

Without a mail server the invitation cannot be emailed. The link is then shown
to you in Settings, and you pass it on yourself.

The account from `NUXT_ADMIN_USERNAME` and `NUXT_ADMIN_PASSWORD` in `.env` is the
first admin. On an existing instance the former owner becomes that admin and
keeps its login.

## Roles

|                                              | Admin | Member |
| -------------------------------------------- | :---: | :----: |
| Customers, quotes, invoices, articles        |   ✓   |   ✓    |
| Sales pipeline and project conversations     |   ✓   |   ✓    |
| Sending quotes and invoices by email         |   ✓   |   ✓    |
| Dashboard, income, expenses, payments        |   ✓   |        |
| Bank reconciliation, reminders, tax export   |   ✓   |        |
| Procurement pipeline                         |   ✓   |        |
| Shared inbox (triage), activity log          |   ✓   |        |
| Business profile, settings, mail connections |   ✓   |        |
| Assistant, MCP access tokens                 |   ✓   |        |
| Users                                        |   ✓   |        |

A member opens the app on the invoice list, and the navigation only shows what
they may use. The split is enforced on the server: what is not listed for
members in `shared/permissions.ts` answers 403, including anything added later.

## Managing users

In **Settings > Team** an admin can:

- make a member an admin and back;
- send a new link, for a lost invitation or a forgotten password;
- disable an account (it is signed out at once and can be enabled again);
- remove an account.

The workspace always keeps at least one active admin, and an admin cannot remove
their own account. Switching back to **On my own** locks every member out
without deleting them.

## Good to know

- A changed role applies to the user's next request; nobody has to sign in again.
- Passwords need at least 10 characters. An admin never sees or sets someone
  else's password.
- Not available in demo mode.
- Procurement projects, reminders and expenses are closed to members everywhere:
  in lists, in the search and when a project is opened by its address.
- The account from `.env` is only created in an empty workspace. A first admin
  that was removed does not come back on the next start.
- An admin can require [two-factor sign-in](two-factor.md) for everyone.
- Sign-in with Google or Microsoft is not part of this yet.
