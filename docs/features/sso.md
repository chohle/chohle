# Sign-in with Google or Microsoft

People can sign in with the Google or Microsoft account of their organisation
instead of a password. It is switched on in `.env`; nothing has to be set up in
the app.

## Setting it up

**Google** ([Google Cloud console](https://console.cloud.google.com/apis/credentials),
"OAuth client ID", type "Web application"):

```sh
CHOHLE_GOOGLE_CLIENT_ID=...
CHOHLE_GOOGLE_CLIENT_SECRET=...
```

**Microsoft** ([Entra admin center](https://entra.microsoft.com), "App
registrations", "Accounts in this organizational directory only", platform
"Web"):

```sh
CHOHLE_MICROSOFT_CLIENT_ID=...
CHOHLE_MICROSOFT_CLIENT_SECRET=...
CHOHLE_MICROSOFT_TENANT=<directory (tenant) id>
```

The redirect address to register with the provider is your instance's address
(`NUXT_SITE_URL`) followed by `/api/auth/sso/google/callback` or
`/api/auth/sso/microsoft/callback`.

Restart the app. The login page now shows a button per provider. If a setting
is incomplete, the server log says which one and the button stays away.

## Who gets in

Signing in with a provider never creates an admin, and by default it creates
nobody:

1. **An existing account.** The provider confirms an email address; the person
   is signed in to the account with that address (the address they were
   invited with, or a username that is the address). An invitation that was
   still open is accepted by this.
2. **A whole domain, if you allow it.** In company mode, with
   `CHOHLE_SSO_DOMAINS=your-company.ch`, anyone whose confirmed address is in
   that domain gets a **member** account on their first sign-in, without an
   invitation. Several domains are separated by commas.
3. **Everyone else is refused**, and the attempt is in the [history](history.md).

After the first sign-in the account is tied to that provider account, not to
the address: a changed address at the provider still signs in to the same
account, and another provider account that later carries the old address does
not. An account is tied to one provider account only, so someone who signed in
with Google cannot add Microsoft later.

To let a person sign in with a different provider account (a new Google
account, or Microsoft instead of Google), an admin disables their account under
**Settings > Team** and enables it again. That lifts the tie; the next sign-in
with the account's address makes a new one.

## Good to know

- **Two-factor still applies.** An account with two-factor sign-in is asked
  for its code after the provider said yes. Where two-factor is required for
  everyone, a new account sets it up before anything else.
- **Passwords keep working** next to it. An account created through a domain
  has no password; an admin can send it a link to set one (Settings > Team).
- **To lock someone out, disable the account** rather than removing it. A
  removed person from an allowed domain would get a new account at the next
  sign-in.
- **Microsoft needs your directory id.** "common" or "organizations" would let
  any Microsoft account in the world try, with an address Microsoft does not
  vouch for, so they are refused.
- **Google must vouch for the address.** A `gmail.com` address is Google's
  own. An address of your domain is accepted only from your organisation's
  Google Workspace: a private Google account that someone once opened on a
  company address is refused, because it outlives the mailbox.
- **Microsoft: the sign-in name counts**, which is always in a domain your
  directory has proven to own. The free-text email field of a directory entry
  is ignored.
- Only what is needed is asked from the provider: the address and the name.
  No access to mail, calendar or files. (Mailbox sync is a separate
  connection, see [Email](email.md).)
- Not available in demo mode.
