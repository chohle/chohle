# Security policy

chohle holds a business's books, customer data, bank statements and mailbox
credentials. Reports of security problems are taken seriously and handled
privately.

## Supported versions

Fixes go into the latest release. There are no maintenance branches for older
versions, so please update before reporting.

## Reporting a vulnerability

Do not open a public issue, discussion or pull request for a security problem.

Report it privately through GitHub:
[Report a vulnerability](https://github.com/chohle/chohle/security/advisories/new)
(Security tab, "Report a vulnerability"). Only the maintainers can read the
report.

Please include:

- what an attacker can do, and what they need for it (no login, the demo mode,
  a logged-in owner);
- the steps or a request that shows the problem;
- the version or commit you tested, and how the instance is deployed (Docker
  image, behind which proxy).

## What to expect

- An acknowledgement within 7 days.
- An assessment and, if the report is confirmed, a fix in a new release. You
  are kept informed through the report's thread.
- Credit in the release notes and the published advisory, unless you prefer
  not to be named.

Please give the fix time to ship before publishing details.

## Scope

In scope: the application in this repository, the published Docker image and
the deployment files shipped here (compose files, Caddyfile, entrypoint).

Out of scope: problems that need access to the server or its `.env`, findings
that only apply to a development setup (`docker-compose.yml`, `yarn dev`), and
reports from automated scanners without a demonstrated impact.

## For operators

[Hosting](https://github.com/chohle/chohle/blob/main/docs/HOSTING.md) describes the supported deployment and its security
settings: secrets, the reverse proxy, rate limiting and backups.
