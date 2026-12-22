# Signed-in devices

Every sign-in is a session the server knows about. Under **Profile > Signed-in
devices** each account sees where it is signed in: the browser and system, the
address, when it signed in and when it was last active.

## Ending sessions

- **Sign out** next to a session ends that one.
- **Sign out everywhere else** ends all but the browser you are using.
- Signing out normally ends the session on the server too, so a copy of the
  browser's cookie is worthless afterwards.
- Changing the password ends every other session of the account.
- A disabled or removed account, and `chohle admin:create <name> --reset`, end
  all of the account's sessions.

A session nobody has used for 30 days ends by itself.

## A sign-in from a new device

When an account signs in from a browser it has not used before, it gets an
email naming the device, the address and the time. The very first sign-in of an
account sends nothing, and neither does the first one after upgrading to the
version that introduced this: there is nothing to compare it with yet.

The email goes to the account's own address. An admin created with
`chohle admin:create` has no address of their own; theirs goes to the email
address in the business profile, so fill that in to get these notices. Without
a mail server nothing is sent, and
signing in is never delayed by it.

If you get such an email and it was not you: sign in, change your password,
choose **Sign out everywhere else**, and set up
[two-factor sign-in](two-factor.md).

## Good to know

- The address shown is the one the server sees. Behind your own reverse proxy,
  set `NUXT_RATE_LIMIT_TRUSTED_PROXY_HOPS` as described in
  [Hosting](../HOSTING.md), or every session shows the proxy's address.
- "New device" is decided from the browser's identification, which a browser
  update changes. An occasional notice after an update is normal. Two machines
  with the very same browser and system version look alike and count as one,
  so this is a warning sign, not a guarantee.
- Upgrading to the version that introduced this signs everyone out once.
- Not available in demo mode.
