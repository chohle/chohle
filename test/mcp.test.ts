import Database from 'better-sqlite3'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createApiToken,
  listApiTokens,
  revokeApiToken,
  verifyApiToken,
  type ApiToken
} from '../server/utils/apiTokens'
import { handleMcpMessage, mcpToolsFor } from '../server/utils/mcp'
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

  it('reports a bad call as a tool error, not a crash', () => {
    const t = token('write')
    expect(call(t, 'create_customer', {}).isError).toBe(true)
    expect(call(t, 'drop_everything').text).toMatch(/Unknown tool/)
  })
})
