# graph-harness

A minimal coding-agent harness built on **LangGraph** (TypeScript / Bun).
Provider-agnostic via the Vercel AI SDK — Anthropic, OpenAI, Google,
Groq, Ollama, anything that has an AI SDK provider or speaks the
OpenAI-compatible API. BYO API key.

Tools, skills, and MCP servers all plug into the same graph. The
agent loop is an explicit topology you can inspect node by node,
not a black box inside an SDK call.

## Install

```bash
git clone <repo-url>
cd graph-harness
bun install
cp .env.example .env
# set LLM_API_KEY in .env
```

Defaults: Anthropic, `claude-sonnet-4-6`. Change via env vars (see
[Provider switching](#provider-switching) below).

## Quick start

```bash
bun run src/index.ts "What's in package.json — just the name and version"
```

```
[graph-harness] workingDir=/home/me/graph-harness
[agent] finish=tool-calls calls=[read_file] in=1853 out=56
[tools] read_file ok (535 chars)
[agent] finish=stop in=2191 out=38
Here are the name and version from `package.json`:

- Name: graph-harness
- Version: 0.0.1
```

The stderr trace shows each LLM round-trip (`agent`) and each tool
execution (`tools`). The final assistant text is the only thing
written to stdout, so you can pipe it.

## Parameters

### `--cwd <dir>` — working directory

Constrain the agent to a specific directory. Every path-based tool
(`read_file`, `write_file`, `edit_file`, `glob`, `grep`, `bash`)
resolves relative paths against this directory and refuses any path
that escapes it.

```bash
bun run src/index.ts --cwd /tmp/some-project "Read text.txt and summarize"
```

```
[graph-harness] workingDir=/tmp/some-project
[agent] finish=tool-calls calls=[read_file] in=1714 out=56
[tools] read_file ok (24 chars)
[agent] finish=stop in=1792 out=22
The file text.txt contains "hello from text.txt".
```

If the agent tries to escape the working directory, the tool refuses
with a clear error and the model sees it:

```
[tools] read_file ERROR: Path 'C:/Windows/System32/drivers/etc/hosts'
  resolves outside the working directory (/tmp/some-project).
  Tools may only touch files inside the wd.
```

Default: `WORKING_DIR` env, then `process.cwd()`.

### `--skills <dir>` — lazy-loaded skill modules

A skill is a `SKILL.md` file with YAML frontmatter, organized as:

```
<skillsDir>/<name>/SKILL.md
```

At startup, graph-harness reads the frontmatter (`name`, `description`)
from every skill and injects a one-line list into the system prompt.
The skill body is NOT loaded — that happens lazily when the agent
calls the `read_skill` tool, only for skills it decides it needs.

```bash
bun run src/index.ts --skills ./examples/skills "cheer me up"
```

```
[graph-harness] workingDir=/home/me/graph-harness skills=[duck]
[agent] finish=tool-calls calls=[read_skill] in=1886 out=54
[tools] read_skill ok (729 chars)
[agent] finish=stop in=2172 out=133
Oh, I've got just the thing to quack you up! 🐥

---

**Why do ducks have feathers?**

👉 *To cover their **butt quacks!*** 😄
...
```

Without the flag, no skills are loaded and the system prompt has no
skills section.

Default: `SKILLS_DIR` env, then none.

### `--mcp <config.json>` — MCP servers

Loads Model Context Protocol servers from a config file. Their tools
get registered alongside the native tools, namespaced
`<server>_<toolName>` (so `context7`'s `query-docs` becomes
`context7_query-docs`).

Config format matches Claude Desktop / Cursor / Continue / OpenCode:

```json
{
  "mcpServers": {
    "context7": {
      "type": "http",
      "url": "https://mcp.context7.com/mcp"
    },
    "my-local-server": {
      "command": "node",
      "args": ["./my-mcp-server.js"]
    }
  }
}
```

Transports supported: `stdio` (spawn a child process), `http`
(Streamable HTTP), `sse` (Server-Sent Events). If a `url` is
present and no `type` is set, http is assumed; otherwise stdio.

```bash
bun run src/index.ts --mcp ./examples/mcp.json "Look up the AI SDK latest version on context7"
```

```
[mcp] context7: 2 tool(s) registered
[graph-harness] workingDir=C:\dev\graph-harness mcp=[context7_resolve-library-id, context7_query-docs]
[agent] finish=tool-calls calls=[context7_resolve-library-id] in=2947 out=82
[tools] context7_resolve-library-id ok (1866 chars)
[agent] finish=tool-calls calls=[context7_query-docs] in=3540 out=90
[tools] context7_query-docs ok (1468 chars)
[agent] finish=stop in=4086 out=406
Here's what Context7 found about the **AI SDK latest version**:

---

## 🚀 AI SDK — Latest Version: **v7.0**

The latest major version of the **AI SDK** (by Vercel) is **version 7.0**.
...
```

A bad server config doesn't kill the run — it logs a warning and the
other servers still register. Clients are closed cleanly when the
graph finishes.

Default: `MCP_CONFIG` env, then no MCP servers.

### Combining flags

All three flags compose:

```bash
bun run src/index.ts \
  --cwd /tmp/my-project \
  --skills ~/.claude/skills \
  --mcp ~/.config/graph-harness/mcp.json \
  "Fix the failing test in src/parser.ts"
```

### Stdin

If no prompt is passed, graph-harness reads from stdin:

```bash
echo "Summarize README.md" | bun run src/index.ts
```

## Provider switching

Three env vars control the LLM:

| Env | Default | Notes |
|---|---|---|
| `LLM_PROVIDER` | `anthropic` | Today: `anthropic`. Add others in `src/llm.ts`. |
| `LLM_MODEL` | `claude-sonnet-4-6` | Any model ID the provider accepts. |
| `LLM_API_KEY` | (required) | Single generic name — no provider-specific env var like `ANTHROPIC_API_KEY`. |

Adding a new provider is three lines in `src/llm.ts` plus
`bun add @ai-sdk/<provider>`. Anything with a Vercel AI SDK provider
package works.

## Built-in tools

| Tool | Purpose |
|---|---|
| `read_file` | Read a file. Returns content with cat -n style line numbers. |
| `write_file` | Whole-file overwrite. Creates parent dirs. |
| `edit_file` | String-replace edit (old_string / new_string). Errors if not unique or not found. |
| `glob` | Enumerate files matching a glob pattern (uses `Bun.Glob`). |
| `grep` | Regex search across glob-matched files. Returns `path:line:content`. |
| `bash` | Run a shell command. Cross-platform via bash; falls back to cmd on Windows. |
| `read_skill` | Load the body of a named skill (only present when `--skills` is set). |

Every path-touching tool routes through a `safeResolve(wd, path)`
that refuses anything escaping the working directory.

## What's where

| Path | Purpose |
|---|---|
| `src/index.ts` | CLI entry — arg parsing, skill discovery, MCP loading, graph invocation |
| `src/graph.ts` | LangGraph topology (nodes + conditional edges) |
| `src/state.ts` | Graph state shape — channels nodes read/write |
| `src/llm.ts` | Provider abstraction — switch on `LLM_PROVIDER` |
| `src/nodes/agent.ts` | One LLM turn — returns tool calls without executing them |
| `src/nodes/tools.ts` | Runs pending tool calls through the pre-hook + handlers |
| `src/nodes/done.ts` | Terminal node — writes final assistant text to stdout |
| `src/tools/` | One file per tool. Definition (LLM-facing) + handler (executed manually). |
| `src/hooks/pre-tool.ts` | PreToolUse hook seam — empty default; override here. |
| `src/skills/loader.ts` | Skill discovery + frontmatter parsing |
| `src/mcp/client.ts` | MCP server connection + tool registration |

## Architecture in one paragraph

The graph has three nodes: `agent` (one LLM turn, returns tool calls
without executing them), `tools` (runs pending tool calls through
the pre-hook + handler dispatch), and `done` (writes final text).
A conditional edge from `agent` routes to `tools` if there are
pending calls and `done` otherwise. `tools` always routes back to
`agent` after executing. The model loop is therefore a graph
traversal you can inspect, abort, or replay at any boundary — not
a black box inside `generateText`.

## Status

This is an example, use as you wish. 

## License

No
