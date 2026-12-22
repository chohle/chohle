// Model Context Protocol server: lets an MCP client (Claude, an IDE, any
// agent) work with this instance through the same tools the in-app assistant
// has. No model runs here; the client brings its own.
//
// It speaks the stateless form of the Streamable HTTP transport: every POST
// carries one JSON-RPC message (or a batch) and gets a JSON answer. There are
// no sessions and no server-initiated messages, so nothing is kept in memory
// between calls.
//
// Reads run directly. Writes go through the assistant's own validation and
// commit path (buildProposal -> commitWithAudit), so they obey the same rules:
// records are created or changed, never deleted, nothing is emailed, invoices
// and quotes start as drafts, and every write lands in the audit trail. The
// approval step the in-app chat has is the MCP client's own tool confirmation.
import type { Database } from 'better-sqlite3'
import pkg from '../../package.json'
import { commitWithAudit } from './assistant/audit'
import { tryRecordAudit } from './audit'
import { buildProposal, PROPOSE_TOOLS, READ_TOOLS, runReadTool } from './assistant/tools'
import type { ApiToken } from './apiTokens'

const PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05']

interface JsonRpcMessage {
  jsonrpc?: unknown
  id?: unknown
  method?: unknown
  params?: unknown
}

interface McpTool {
  name: string
  description: string
  inputSchema: Record<string, unknown>
  annotations: Record<string, unknown>
}

// propose_customer -> create_customer, propose_edit_customer -> update_customer.
function writeName(proposeName: string): string {
  return proposeName.replace(/^propose_edit_/, 'update_').replace(/^propose_/, 'create_')
}

// The assistant's descriptions talk about proposing for approval; over MCP the
// call itself saves.
function writeDescription(text: string): string {
  return (
    text
      .replace(/\s*\(user must approve\)/, '')
      .replace(/^Propose (creating|logging) /, 'Create ')
      .replace(/^Propose changing /, 'Change ')
      .replace(/^Propose (an? )/, 'Create $1') + ' Saved immediately.'
  )
}

const READ: McpTool[] = READ_TOOLS.map((t) => ({
  name: t.function.name,
  description: t.function.description,
  inputSchema: t.function.parameters,
  annotations: { readOnlyHint: true }
}))

// "Destructive" in MCP terms means a call can overwrite what is stored. Every
// update does, and a new default signature takes the flag from the old one.
function overwrites(proposeName: string): boolean {
  return proposeName.startsWith('propose_edit_') || proposeName === 'propose_signature'
}

const WRITE: McpTool[] = PROPOSE_TOOLS.map((t) => ({
  name: writeName(t.function.name),
  description: writeDescription(t.function.description),
  inputSchema: t.function.parameters,
  annotations: { readOnlyHint: false, destructiveHint: overwrites(t.function.name) }
}))

const READ_NAMES = new Set(READ.map((t) => t.name))
const PROPOSE_BY_WRITE_NAME = new Map(
  PROPOSE_TOOLS.map((t) => [writeName(t.function.name), t.function])
)

interface Schema {
  type?: string
  required?: string[]
  properties?: Record<string, Schema>
  items?: Schema
  minItems?: number
}

const TYPE_CHECKS: Record<string, (v: unknown) => boolean> = {
  string: (v) => typeof v === 'string',
  number: (v) => typeof v === 'number' && Number.isFinite(v),
  integer: (v) => typeof v === 'number' && Number.isInteger(v),
  boolean: (v) => typeof v === 'boolean',
  array: (v) => Array.isArray(v),
  object: (v) => !!v && typeof v === 'object' && !Array.isArray(v)
}

/**
 * The first way `value` breaks the tool's own input schema, or null. The
 * in-app assistant is lenient with a model's sloppy arguments because a person
 * reviews the result before it is saved. Here nobody does, so a call that
 * leaves out a required field (a line without a price, say) is refused rather
 * than saved with a guessed value.
 */
export function schemaViolation(schema: Schema, value: unknown, path = ''): string | null {
  const at = path || 'arguments'
  const check = schema.type ? TYPE_CHECKS[schema.type] : undefined
  if (check && !check(value)) return `${at} must be of type ${schema.type}`

  if (Array.isArray(value)) {
    if (schema.minItems && value.length < schema.minItems) {
      return `${at} needs at least ${schema.minItems} item(s)`
    }
    if (!schema.items) return null
    for (const [i, item] of value.entries()) {
      const bad = schemaViolation(schema.items, item, `${path}[${i}]`)
      if (bad) return bad
    }
    return null
  }

  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>
    for (const key of schema.required ?? []) {
      if (obj[key] === undefined || obj[key] === null) {
        return `${path ? `${path}.` : ''}${key} is required`
      }
    }
    for (const [key, sub] of Object.entries(schema.properties ?? {})) {
      if (obj[key] === undefined || obj[key] === null) continue
      const bad = schemaViolation(sub, obj[key], path ? `${path}.${key}` : key)
      if (bad) return bad
    }
  }
  return null
}

export function mcpToolsFor(token: Pick<ApiToken, 'scope'>): McpTool[] {
  return token.scope === 'write' ? [...READ, ...WRITE] : READ
}

const INSTRUCTIONS =
  'chohle is the bookkeeping of one Swiss freelancer or one-person company: customers, ' +
  'invoices with QR-bill, quotes, expenses, income. Amounts are in CHF. Look records up ' +
  '(find_customer, get_invoice, get_quote) before creating or changing anything that refers ' +
  'to them. Invoices and quotes are created as drafts; sending them is done in the app.'

function result(id: unknown, value: unknown) {
  return { jsonrpc: '2.0', id, result: value }
}
function failure(id: unknown, code: number, message: string) {
  return { jsonrpc: '2.0', id: id ?? null, error: { code, message } }
}

function errorText(err: unknown): string {
  const e = err as { statusMessage?: string; message?: string }
  return e?.statusMessage || e?.message || 'error'
}

function callTool(db: Database, token: ApiToken, params: unknown, ip?: string) {
  const { name, arguments: rawArgs } = (params ?? {}) as { name?: unknown; arguments?: unknown }
  const args =
    rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs)
      ? (rawArgs as Record<string, unknown>)
      : {}
  const text = (value: unknown, isError = false) => ({
    content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }],
    isError
  })

  if (typeof name !== 'string') return text('Tool name required', true)
  try {
    if (READ_NAMES.has(name)) return text(runReadTool(name, args))

    const tool = PROPOSE_BY_WRITE_NAME.get(name)
    if (!tool) return text(`Unknown tool: ${name}`, true)
    if (token.scope !== 'write') {
      return text('This access token is read-only. Create one that may write in Settings.', true)
    }
    const invalid = schemaViolation(tool.parameters as Schema, args)
    if (invalid) return text(`Invalid arguments: ${invalid}`, true)
    const proposal = buildProposal(tool.name, args)
    const result = commitWithAudit(db, [proposal.action], `mcp:${token.name}`)
    // Not a request under /api, so the audit middleware does not see it.
    tryRecordAudit(db, { actor: `mcp:${token.name}`, action: 'mcp.write', target: name, ip })
    return text(result)
  } catch (err) {
    // A tool error is an answer for the model to act on, not a protocol error.
    return text(errorText(err), true)
  }
}

/**
 * Answer one JSON-RPC message. Returns null for a notification, which gets no
 * answer.
 */
export function handleMcpMessage(
  db: Database,
  token: ApiToken,
  message: unknown,
  ip?: string
): object | null {
  const msg = (message ?? {}) as JsonRpcMessage
  if (!message || typeof message !== 'object' || msg.jsonrpc !== '2.0') {
    return failure(null, -32600, 'Invalid Request')
  }
  // An id is a string or a number. Anything else cannot be answered to.
  if (msg.id !== undefined && typeof msg.id !== 'string' && typeof msg.id !== 'number') {
    return failure(null, -32600, 'Invalid Request')
  }
  if (typeof msg.method !== 'string') {
    // A response from the client to something we never asked: nothing to do.
    return msg.id === undefined ? null : failure(msg.id, -32600, 'Invalid Request')
  }
  const isNotification = msg.id === undefined
  if (isNotification) return null

  switch (msg.method) {
    case 'initialize': {
      const asked = (msg.params as { protocolVersion?: unknown } | undefined)?.protocolVersion
      return result(msg.id, {
        protocolVersion:
          typeof asked === 'string' && PROTOCOL_VERSIONS.includes(asked)
            ? asked
            : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'chohle', version: pkg.version },
        instructions: INSTRUCTIONS
      })
    }
    case 'ping':
      return result(msg.id, {})
    case 'tools/list':
      return result(msg.id, { tools: mcpToolsFor(token) })
    case 'tools/call':
      return result(msg.id, callTool(db, token, msg.params, ip))
    default:
      return failure(msg.id, -32601, `Method not found: ${msg.method}`)
  }
}
