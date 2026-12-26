import Database from 'better-sqlite3'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createApiToken,
  listApiTokens,
  revokeApiToken,
  verifyApiToken,
  type ApiToken
} from '../server/utils/apiTokens'
import { handleMcpMessage, mcpToolsFor, schemaViolation } from '../server/utils/mcp'
import { runMigrations } from '../server/utils/migrate'

let db: Database.Database

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  db.prepare("INSERT INTO sender (id, name) VALUES (1, 'Me GmbH')").run()
  // The assistant's tools resolve the database the way a request does.
  vi.stubGlobal('useDb', () => db)
})

function token(scope: 'read' | 'write'): ApiToken {
  return createApiToken(db, { name: `${scope} token`, scope })
}

function call(t: ApiToken, name: string, args: Record<string, unknown> = {}) {
  const answer = handleMcpMessage(db, t, {
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: { name, arguments: args }
  }) as { result: { content: { text: string }[]; isError: boolean } }
  return { isError: answer.result.isError, text: answer.result.content[0]!.text }
}

describe('api tokens', () => {
  it('shows a token once and stores only its hash', () => {
    const created = createApiToken(db, { name: 'Laptop', scope: 'read' })
    expect(created.token).toMatch(/^chohle_[A-Za-z0-9_-]{43}$/)
    expect(created.hint).toBe(created.token.slice(-4))

    const stored = db.prepare('SELECT * FROM api_tokens').get() as Record<string, unknown>
    expect(JSON.stringify(stored)).not.toContain(created.token)
    expect(JSON.stringify(listApiTokens(db))).not.toContain(created.token)
  })

  it('verifies the right token only, and not after it is revoked', () => {
    const created = createApiToken(db, { name: 'Laptop', scope: 'write' })
    expect(verifyApiToken(db, created.token)).toMatchObject({ name: 'Laptop', scope: 'write' })
    expect(verifyApiToken(db, created.token + 'x')).toBeNull()
    expect(verifyApiToken(db, 'chohle_')).toBeNull()
    expect(verifyApiToken(db, undefined)).toBeNull()
    expect(listApiTokens(db)[0]!.last_used_at).not.toBeNull()

    expect(revokeApiToken(db, created.id)).toBe(true)
    expect(verifyApiToken(db, created.token)).toBeNull()
  })

  it('works only while the admin who created it is an active admin', () => {
    db.prepare(
      "INSERT INTO users (id, username, password_hash, role, status) VALUES (7, 'a', 'h', 'admin', 'active')"
    ).run()
    const created = createApiToken(db, { name: 'Laptop', scope: 'write' }, 7)
    expect(verifyApiToken(db, created.token)).not.toBeNull()

    db.prepare("UPDATE users SET role = 'member' WHERE id = 7").run()
    expect(verifyApiToken(db, created.token)).toBeNull()
    db.prepare("UPDATE users SET role = 'admin', status = 'disabled' WHERE id = 7").run()
    expect(verifyApiToken(db, created.token)).toBeNull()
    db.prepare("UPDATE users SET status = 'active' WHERE id = 7").run()
    expect(verifyApiToken(db, created.token)).not.toBeNull()

    db.prepare('DELETE FROM users WHERE id = 7').run()
    expect(listApiTokens(db)).toHaveLength(0)
  })

  it('rejects a missing name and an unknown scope', () => {
    expect(() => createApiToken(db, { name: ' ', scope: 'read' })).toThrow()
    expect(() => createApiToken(db, { name: 'x', scope: 'admin' })).toThrow()
  })
})

describe('mcp protocol', () => {
  it('answers initialize with a version the client asked for', () => {
    const answer = handleMcpMessage(db, token('read'), {
      jsonrpc: '2.0',
      id: 0,
      method: 'initialize',
      params: { protocolVersion: '2025-03-26', capabilities: {} }
    }) as { result: { protocolVersion: string; serverInfo: { name: string } } }
    expect(answer.result.protocolVersion).toBe('2025-03-26')
    expect(answer.result.serverInfo.name).toBe('chohle')
  })

  it('gives notifications no answer and unknown methods an error', () => {
    const t = token('read')
    expect(
      handleMcpMessage(db, t, { jsonrpc: '2.0', method: 'notifications/initialized' })
    ).toBeNull()
    expect(handleMcpMessage(db, t, { jsonrpc: '2.0', id: 5, method: 'resources/list' })).toEqual({
      jsonrpc: '2.0',
      id: 5,
      error: { code: -32601, message: 'Method not found: resources/list' }
    })
    expect(handleMcpMessage(db, t, 'nonsense')).toMatchObject({ error: { code: -32600 } })
  })

  it('accepts only a string or a number as request id', () => {
    const t = token('read')
    expect(handleMcpMessage(db, t, { jsonrpc: '2.0', id: {}, method: 'ping' })).toEqual({
      jsonrpc: '2.0',
      id: null,
      error: { code: -32600, message: 'Invalid Request' }
    })
    expect(handleMcpMessage(db, t, { jsonrpc: '2.0', id: 0, method: 'ping' })).toEqual({
      jsonrpc: '2.0',
      id: 0,
      result: {}
    })
  })

  it('marks tools that overwrite stored values as destructive', () => {
    const hint = Object.fromEntries(
      mcpToolsFor({ scope: 'write' }).map((x) => [x.name, x.annotations.destructiveHint])
    )
    expect(hint.create_customer).toBe(false)
    expect(hint.update_invoice).toBe(true)
    expect(hint.create_signature).toBe(true)
    expect(hint.list_invoices).toBeUndefined()
  })

  it('lists write tools only for a token that may write, and none that delete or send', () => {
    const read = mcpToolsFor({ scope: 'read' }).map((x) => x.name)
    const write = mcpToolsFor({ scope: 'write' }).map((x) => x.name)
    expect(read).toContain('list_invoices')
    expect(read.some((n) => n.startsWith('create_') || n.startsWith('update_'))).toBe(false)
    expect(write).toEqual(expect.arrayContaining(['create_customer', 'update_invoice']))
    expect(write.some((n) => /delete|remove|send|propose/.test(n))).toBe(false)
  })
})

describe('mcp tools', () => {
  it('reads with a read-only token and refuses to write with it', () => {
    const t = token('read')
    expect(call(t, 'get_overview').isError).toBe(false)

    const refused = call(t, 'create_customer', { name: 'Nope AG' })
    expect(refused.isError).toBe(true)
    expect(refused.text).toMatch(/read-only/)
    expect((db.prepare('SELECT COUNT(*) n FROM customers').get() as { n: number }).n).toBe(0)
  })

  it('creates a record with a write token and records it in the audit trail', () => {
    const t = token('write')
    const made = call(t, 'create_customer', { name: 'Muster AG', city: 'Bern' })
    expect(made.isError).toBe(false)
    expect(JSON.parse(made.text).created[0]).toMatchObject({ kind: 'customer', label: 'Muster AG' })

    expect(db.prepare('SELECT name, city FROM customers').get()).toEqual({
      name: 'Muster AG',
      city: 'Bern'
    })
    expect(db.prepare('SELECT username, status FROM assistant_audit').get()).toEqual({
      username: 'mcp:write token',
      status: 'committed'
    })
  })

  it('leaves a line in the history with the address the call came from', () => {
    handleMcpMessage(
      db,
      token('write'),
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'create_customer', arguments: { name: 'Muster AG' } }
      },
      '203.0.113.9'
    )
    expect(db.prepare('SELECT actor, action, target, ip FROM audit_log').get()).toEqual({
      actor: 'mcp:write token',
      action: 'mcp.write',
      target: 'create_customer',
      ip: '203.0.113.9'
    })
  })

  it('refuses a write that leaves out a required field instead of guessing it', () => {
    const t = token('write')
    call(t, 'create_customer', { name: 'Muster AG' })
    const customerId = (db.prepare('SELECT id FROM customers').get() as { id: number }).id
    const line = { description: 'Beratung', quantity: 8, unitPriceChf: 150 }
    const made = call(t, 'create_invoice', { customerId, title: 'Beratung', lines: [line] })
    expect(made.isError).toBe(false)
    const id = JSON.parse(made.text).created.find((c: { kind: string }) => c.kind === 'invoice').id
    // A draft has no stored total; the tool works it out (8 x 150, no VAT set up).
    expect(JSON.parse(call(t, 'get_invoice', { id }).text).totals.totalRappen).toBe(120000)
    // Once a total is frozen on the invoice, that is the only one reported.
    db.prepare('UPDATE invoices SET total_rappen = 99900 WHERE id = ?').run(id)
    expect(JSON.parse(call(t, 'get_invoice', { id }).text).totals).toBeUndefined()
    db.prepare('UPDATE invoices SET total_rappen = NULL WHERE id = ?').run(id)
    const items = () => db.prepare('SELECT unit_price_rappen FROM invoice_items').all()
    const before = items()

    const noPrice = call(t, 'update_invoice', {
      id,
      lines: [{ description: 'Beratung', quantity: 1 }]
    })
    expect(noPrice.isError).toBe(true)
    expect(noPrice.text).toMatch(/lines\[0\]\.unitPriceChf is required/)
    expect(call(t, 'update_invoice', { id, lines: [{ ...line, quantity: '8' }] }).text).toMatch(
      /lines\[0\]\.quantity must be of type number/
    )
    expect(items()).toEqual(before)

    // A price of zero that was actually given is a valid line.
    expect(call(t, 'update_invoice', { id, lines: [{ ...line, unitPriceChf: 0 }] }).isError).toBe(
      false
    )
  })

  it('checks nested values against a schema', () => {
    const schema = {
      type: 'object',
      required: ['name'],
      properties: { name: { type: 'string' }, tags: { type: 'array', minItems: 1 } }
    }
    expect(schemaViolation(schema, { name: 'a' })).toBeNull()
    expect(schemaViolation(schema, {})).toBe('name is required')
    expect(schemaViolation(schema, { name: 1 })).toBe('name must be of type string')
    expect(schemaViolation(schema, { name: 'a', tags: [] })).toBe('tags needs at least 1 item(s)')
  })

  it('reports a bad call as a tool error, not a crash', () => {
    const t = token('write')
    expect(call(t, 'create_customer', {}).isError).toBe(true)
    expect(call(t, 'drop_everything').text).toMatch(/Unknown tool/)
  })
})
