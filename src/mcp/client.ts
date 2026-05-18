// MCP integration. Load servers from a config file, list their
// tools, and return them in the same { tools, handlers } shape
// the native tools registry uses — so MCP tools and native tools
// look identical to the agent + tools node.
//
// Config format matches the de-facto standard (Claude Desktop,
// Cursor, Continue, OpenCode):
//
//   {
//     "mcpServers": {
//       "<name>": {
//         "type":    "stdio" | "http" | "sse",   (optional, inferred)
//         "command": "<argv[0]>",                (stdio)
//         "args":    ["..."],                    (stdio)
//         "env":     { ... },                    (stdio)
//         "url":     "https://..."               (http / sse)
//       }
//     }
//   }
//
// Transport inference: if a `url` is present we use http/sse;
// otherwise stdio with command+args. Explicit `type` overrides.
//
// Tools are namespaced `<server>_<toolName>` to avoid collisions
// (matches Claude Code's convention).

import { readFileSync } from 'node:fs'
import { jsonSchema, tool } from 'ai'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { ToolHandler } from '../tools/index.ts'

interface MCPServerConfig {
  type?: 'stdio' | 'http' | 'sse'
  command?: string
  args?: string[]
  env?: Record<string, string>
  url?: string
}

interface MCPConfig {
  mcpServers?: Record<string, MCPServerConfig>
}

export interface MCPRegistration {
  tools: Record<string, ReturnType<typeof tool>>
  handlers: Record<string, ToolHandler>
  /** Call after the run ends to disconnect every server cleanly. */
  close: () => Promise<void>
}

const CLIENT_INFO = { name: 'graph-harness', version: '0.0.1' }
const CLIENT_CAPS = { capabilities: {} }

export async function loadMCP(configPath: string): Promise<MCPRegistration> {
  const raw = readFileSync(configPath, 'utf8')
  const config: MCPConfig = JSON.parse(raw)
  const servers = config.mcpServers ?? {}

  const tools: Record<string, ReturnType<typeof tool>> = {}
  const handlers: Record<string, ToolHandler> = {}
  const clients: Client[] = []

  for (const [serverName, serverConfig] of Object.entries(servers)) {
    try {
      const client = await connectServer(serverName, serverConfig)
      clients.push(client)

      const { tools: mcpTools } = await client.listTools()
      for (const t of mcpTools) {
        const namespaced = `${serverName}_${t.name}`
        tools[namespaced] = tool({
          description: t.description ?? `${serverName}.${t.name}`,
          // MCP returns JSON Schema; jsonSchema() lifts it into AI SDK shape.
          inputSchema: jsonSchema(t.inputSchema as any),
        })
        handlers[namespaced] = makeHandler(client, t.name)
      }
      console.error(`[mcp] ${serverName}: ${mcpTools.length} tool(s) registered`)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      console.error(`[mcp] ${serverName}: FAILED to connect — ${msg}`)
      // Continue with other servers; one bad config shouldn't kill the run.
    }
  }

  return {
    tools,
    handlers,
    close: async () => {
      for (const c of clients) {
        try { await c.close() } catch { /* best-effort */ }
      }
    },
  }
}

async function connectServer(name: string, c: MCPServerConfig): Promise<Client> {
  const client = new Client(CLIENT_INFO, CLIENT_CAPS)

  // Transport pick — explicit `type` wins, else infer from url/command.
  const type = c.type ?? (c.url ? 'http' : 'stdio')

  if (type === 'stdio') {
    if (!c.command) throw new Error(`stdio MCP "${name}" missing 'command'`)
    await client.connect(new StdioClientTransport({
      command: c.command,
      args: c.args ?? [],
      env: c.env,
    }))
  } else if (type === 'sse') {
    if (!c.url) throw new Error(`sse MCP "${name}" missing 'url'`)
    await client.connect(new SSEClientTransport(new URL(c.url)))
  } else if (type === 'http') {
    if (!c.url) throw new Error(`http MCP "${name}" missing 'url'`)
    await client.connect(new StreamableHTTPClientTransport(new URL(c.url)))
  } else {
    throw new Error(`unknown transport type: ${type}`)
  }

  return client
}

function makeHandler(client: Client, toolName: string): ToolHandler {
  return async (input: any) => {
    const result = await client.callTool({ name: toolName, arguments: input })
    return formatResult(result)
  }
}

// MCP tool results come back as a sequence of content items (text,
// image, resource refs). We flatten text items, note non-text ones.
function formatResult(result: any): string {
  const parts: string[] = []
  for (const item of result.content ?? []) {
    if (item.type === 'text') {
      parts.push(item.text)
    } else if (item.type === 'image') {
      parts.push(`[image content omitted — mimeType=${item.mimeType ?? '?'}]`)
    } else if (item.type === 'resource') {
      parts.push(`[resource ${item.resource?.uri ?? '?'}]`)
    } else {
      parts.push(`[unknown content type: ${item.type}]`)
    }
  }
  if (result.isError) {
    parts.unshift('Tool returned an error result:')
  }
  return parts.join('\n')
}
