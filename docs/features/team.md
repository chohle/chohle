# Accounts, company mode and roles

chohle starts as a tool for one person: one admin account and nothing to
manage. A company switches on company mode and invites the people it works
with. One instance is one company: everyone works in the same books.

## The admin account

No account is configured in `.env`. The admin is created on the server, with a
command, once the app has started for the first time:

```bash
# Production (docker-compose.prod.yml)
docker compose -f docker-compose.prod.yml exec app chohle admin:create eli

# Development (docker compose up)
docker compose exec app yarn chohle admin:create eli

# Without Docker, in the project folder
yarn chohle admin:create eli
```

It asks for the password twice, without showing it. The password needs at least
10 characters and is stored only as a hash. For a script, pass it as the second
argument (`chohle admin:create eli 'a-long-password'`) or pipe it in once, as a
single line; a password
on the command line ends up in the shell history, so prefer the prompt. A
password that starts with dashes goes after `--`.

Without Docker the command reads the `.env` of the folder it is run in, as
`yarn dev` does, so both open the same database (`DATABASE_PATH`). A server
started by hand with `node .output/server/index.mjs` reads no `.env`: give it
the same paths in its environment, or the command works on another database
than the one the server uses.

The command can be run again for a further admin. It never changes an existing
account unless you add `--reset`:

```bash
docker compose -f docker-compose.prod.yml exec app chohle admin:create eli --reset
```

`--reset` is the way back in after a lockout. It gives the account the new
password, makes it an active admin again and switches its two-factor sign-in
off. Whoever can run commands on the server can do this, so the server itself
has to be protected; nobody can do it from a browser.

After the first sign-in, set up [two-factor sign-in](two-factor.md) under
**Profile**.

## Company mode

Whether several people work in the instance is a setting of the installation,
in `.env`:

```bash
CHOHLE_TEAM=true
```

Restart the app after changing it. It is **off by default**.

|                         | Off (on your own) | `CHOHLE_TEAM=true` (company) |
| ----------------------- | ----------------- | ---------------------------- |
| Accounts                | Admins only       | Admins and members           |
| **Settings > Team**     | Not shown         | Shown to admins              |
| Inviting users          | Not possible      | By an admin                  |
| Member accounts         | Cannot sign in    | Can sign in                  |
| Two-factor for everyone | Per account only  | An admin can require it      |

Switching it off later locks every member out without deleting anything;
switching it on again lets them back in. A two-factor requirement for everyone
is part of company mode: while the mode is off it does not apply, and each
admin decides for their own account. It applies again when the mode comes back.

## Inviting people

1. Open **Settings > Team**.
2. Enter name, email address and role.
3. They get an email with a link, open it and choose their own password. The
   link works once and for 7 days. Their login name is their email address.

Without a mail server the invitation cannot be emailed. The link is then shown
to you in Settings, and you pass it on yourself.

With [sign-in with Google or Microsoft](sso.md) set up, an invited person can
also accept by signing in with the invited address, and a whole email domain
can be allowed to join as members without invitations.

## Roles

There are three roles. An **admin** is the company owner or whoever keeps the
books: everything is open. A **member** is staff who write quotes and invoices:
they work with customers and sales and do not see the company's money. An
**accountant** is the fiduciary or bookkeeper from outside: they see the books
and download the tax export, and cannot change anything.

### What each role can do

| Area                  | What                                                      | Admin | Member | Accountant |
| --------------------- | --------------------------------------------------------- | :---: | :----: | :--------: |
| **Customers**         | See                                                       |   ✓   |   ✓    |     ✓      |
|                       | Create, change, delete                                    |   ✓   |   ✓    |            |
| **Articles**          | See                                                       |   ✓   |   ✓    |     ✓      |
|                       | Create, change, delete                                    |   ✓   |   ✓    |            |
| **Quotes**            | See, PDF                                                  |   ✓   |   ✓    |     ✓      |
|                       | Write, change, send by email, attach documents            |   ✓   |   ✓    |            |
| **Invoices**          | See, PDF with QR-bill                                     |   ✓   |   ✓    |     ✓      |
|                       | Write, change, send by email                              |   ✓   |   ✓    |            |
|                       | Mark paid or unpaid, change or delete a paid invoice      |   ✓   |        |            |
|                       | Send payment reminders                                    |   ✓   |        |            |
| **Letters**           | See, PDF                                                  |   ✓   |   ✓    |     ✓      |
|                       | Write, finish, delete drafts, save templates              |   ✓   |   ✓    |            |
|                       | Delete a finished letter                                  |   ✓   |        |            |
|                       | The same for a payment reminder                           |   ✓   |        |            |
| **Sales pipeline**    | See projects, stages, notes                               |   ✓   |   ✓    |     ✓      |
|                       | Read the email conversations of a project                 |   ✓   |   ✓    |            |
|                       | Change them                                               |   ✓   |   ✓    |            |
| **Procurement**       | See supplier projects                                     |   ✓   |        |     ✓      |
|                       | Change them (closing one books an expense)                |   ✓   |        |            |
| **Search**            | Customers, quotes, invoices, sales projects               |   ✓   |   ✓    |     ✓      |
|                       | Expenses, procurement projects in the results             |   ✓   |        |     ✓      |
| **Dashboard**         | Turnover, open amounts, profit                            |   ✓   |        |     ✓      |
|                       | Own start page: documents that wait, own latest documents |       |   ✓    |            |
| **Money**             | See income, expenses with receipts, payments, categories  |   ✓   |        |     ✓      |
|                       | Change them                                               |   ✓   |        |            |
| **Bank**              | See statements and reconciliation                         |   ✓   |        |     ✓      |
|                       | Bank connection, import, reconcile                        |   ✓   |        |            |
| **Reminders**         | See what is overdue                                       |   ✓   |        |     ✓      |
| **Tax export**        | Download the year-end export                              |   ✓   |        |     ✓      |
|                       | Add receipts, mark as not needed                          |   ✓   |        |            |
| **Shared inbox**      | Unassigned incoming mail                                  |   ✓   |        |            |
| **Activity**          | Feed of business events (paid, sent, overdue)             |   ✓   |        |     ✓      |
| **History**           | Who did what, sign-ins, refused attempts                  |   ✓   |        |            |
| **Assistant and MCP** | In-app assistant, access tokens                           |   ✓   |        |            |
| **Business profile**  | Read the sender details (for documents)                   |   ✓   |   ✓    |     ✓      |
|                       | Change them, logo, email template, reminder texts         |   ✓   |        |            |
| **Settings**          | Appearance (theme) and language, for oneself              |   ✓   |   ✓    |     ✓      |
|                       | Mail connections, everything else                         |   ✓   |        |            |
| **Own account**       | Password, two-factor sign-in, signed-in devices           |   ✓   |   ✓    |     ✓      |
| **Users**             | Invite, change role, disable, remove, reset two-factor    |   ✓   |        |            |
|                       | Require two-factor sign-in for everyone                   |   ✓   |        |            |

A member opens the app on their own start page (drafts, quotes without an
answer, unpaid invoices, their latest documents), and the navigation only shows
what they may use. An accountant sees the pages of the books without any button
that adds, changes, sends or deletes.

### How it is enforced

The split is decided on the server, not by hiding buttons. `shared/permissions.ts`
lists what a member and an accountant may call; everything that is not on
their list answers 403. For an accountant the list holds reading only. A feature added later is therefore admin-only until someone puts
it on the list on purpose. The role is read from the database on every request,
so a changed role applies at once.

## Managing users

In **Settings > Team** an admin can:

- make a member an admin and back;
- send a new link, for a lost invitation or a forgotten password;
- disable an account (it is signed out at once and can be enabled again);
- reset a user's two-factor sign-in after a lost phone;
- remove an account.

The workspace always keeps at least one active admin, and an admin cannot remove
their own account.

## Good to know

- Passwords need at least 10 characters. An admin never sees or sets someone
  else's password. The link for an account that is already in use goes to that
  person's email address only; the admin gets to see it only when the mail
  could not be sent, and the History then says so.
- A link from an admin works only while that admin is an active admin. It
  also ends when the account changes its password, signs out everywhere or
  switches on two-factor sign-in.
- With two-factor sign-in on, a password link sets the password but does not
  sign in: the login page asks for the code as usual.
- Not available in demo mode.
- An instance set up before this command existed keeps its admin account and
  password. `NUXT_ADMIN_USERNAME` and `NUXT_ADMIN_PASSWORD` in `.env` are no
  longer read and can be deleted.
- The app does not start in production while an admin still has the old
  default password `change-me`; the log names the command that fixes it. Coming
  from an older version, read [Upgrading](../UPGRADING.md).
