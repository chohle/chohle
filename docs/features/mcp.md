# MCP server (optional)

chohle can act as a [Model Context Protocol](https://modelcontextprotocol.io)
server. An AI assistant you already use (Claude, an IDE, any MCP client) can
then read your books and draft records for you, without a model running on your
server. It is the alternative to the [built-in assistant](assistant.md) for
people who do not want to host a local LLM.

It is **off until you create an access token**. Not available in demo mode.

## Turning it on

1. Open **Settings > MCP access**.
2. Create a token. Give it a name (one per device or client) and choose what it
   may do: **Read only**, or **Read, create and change**.
3. Copy the token. It is shown once; chohle keeps only a hash of it.
4. Add the server to your client. The address is `https://<your domain>/mcp`
   and the token goes in the `Authorization: Bearer <token>` header.

For Claude Code:

```bash
claude mcp add --transport http chohle https://<your domain>/mcp \
  --header "Authorization: Bearer <token>"
```

Other clients take the same two things, an HTTP server address and a header, in
their own configuration format.

Revoking a token in Settings locks its client out at once. Revoke all tokens and
MCP access is off again.

## What a client can do

The tools are the ones the built-in assistant has.

| Entity     | Read | Create | Change |
| ---------- | :--: | :----: | :----: |
| Customers  |  ✓   |   ✓    |   ✓    |
| Invoices   |  ✓   |   ✓    |   ✓    |
| Quotes     |  ✓   |   ✓    |   ✓    |
| Articles   |  ✓   |   ✓    |   ✓    |
| Signatures |  ✓   |   ✓    |   ✓    |
| Expenses   |  ✓   |   ✓    |        |
| Income     |      |   ✓    |        |
| Categories |  ✓   |        |        |
| Overview   |  ✓   |        |        |

Create and Change need a token that may write.

- **Nothing can be deleted and no email can be sent.** There are no such tools.
- **Invoices and quotes are created as drafts.** Sending stays a step you take
  in the app.
- **Every write is validated** by the same code the app uses, and recorded in
  the audit trail under `mcp:<token name>`.

## How this differs from the built-in assistant

The built-in assistant shows an Approve / Cancel card before anything is saved.
Over MCP there is no such card in chohle: a write tool saves when it is called.
The confirmation step is your MCP client's own, which asks before it runs a
tool. If you want to be sure nothing is written, use a read-only token.

Your data leaves your server when a client reads it: whatever a tool returns is
sent to the model your client uses. With a local LLM and the built-in assistant
it does not.

## Security

- The endpoint accepts only a valid access token. The login session is not
  used, so a web page you visit cannot reach it through your browser.
- Tokens are 256 bits of randomness and are stored hashed.
- A token works only while the admin who created it is an active admin. It
  stops when that account is disabled or made a member, and is deleted with
  the account.
- Requests are rate limited (120 a minute per client address).
- Use it over HTTPS only; the token travels in a header.

## Technical notes

- Transport: Streamable HTTP, stateless. Each `POST /mcp` carries one JSON-RPC
  message (or a batch) and receives a JSON answer. There is no session and no
  server-sent stream, so `GET /mcp` answers 405.
- Supported methods: `initialize`, `ping`, `tools/list`, `tools/call`.
- Code: `server/routes/mcp.ts`, `server/utils/mcp.ts`,
  `server/utils/apiTokens.ts`.
