# Two-factor sign-in (optional)

With two-factor sign-in, the password alone is not enough: signing in also needs
a six-digit code from an authenticator app on your phone. It works for a single
owner and for every user of a [team workspace](team.md).

It is **off by default** and each account switches it on for itself.

## Setting it up

1. Open **Profile > Two-factor sign-in**, enter your password and choose
   **Set up**. An account that only signs in with Google or Microsoft has no
   password and is not asked.
2. Scan the QR code with an authenticator app (Google Authenticator, Microsoft
   Authenticator, 1Password, Aegis and others), or type the key in by hand.
3. Enter the code the app shows. Only then is it switched on.
4. Save the eight recovery codes. They are shown once.

The server needs `CHOHLE_SECRET`, because the key shared with the app is stored
encrypted.

## Signing in

After the password, the login page asks for the code. Each code works once, and
a wrong code counts as a failed attempt for the login throttle.

## Lost phone

- **Recovery code:** type one instead of the app's code. Each works once.
- **In a team:** an admin opens **Settings > Team** and chooses **Reset
  two-factor** for the user, who then signs in with the password alone. An
  admin cannot reset their own this way; that needs the password, in the
  profile.
- **Sole admin with no recovery codes left:** run the admin command on the
  server with `--reset`, with the login name of the locked-out account. It sets
  a new password and switches two-factor sign-in off for that account:

  ```bash
  docker compose -f docker-compose.prod.yml exec app chohle admin:create owner --reset
  ```

  The other ways to run it (development, without Docker) are on the
  [accounts page](team.md#the-admin-account). The account can then set
  two-factor up again.

## Requiring it for everyone

In **Settings > Team** an admin can require two-factor sign-in. The admin has to
have set it up for their own account first. From then on, an account without it
can open nothing but its profile until the setup is done; a newly invited user
does it right after choosing a password. While it is required, nobody can switch
their own off.

## Switching it off

**Profile > Two-factor sign-in > Switch off**, confirmed with the password. This
also deletes the recovery codes.

## Good to know

- The codes follow the open TOTP standard (RFC 6238), so any authenticator app
  works and nothing is sent to an outside service.
- The server's clock must be roughly right; codes from 30 seconds earlier or
  later are still accepted.
- Recovery codes are stored hashed and cannot be shown again. To get new ones,
  switch two-factor off and set it up again. Where it is required you cannot
  switch it off yourself: ask another admin to reset yours in **Settings >
  Team**, or, as the only admin, lift the requirement for a moment.
- MCP access tokens are not affected: a token is its own credential.
- Not available in demo mode.
