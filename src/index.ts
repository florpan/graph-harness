// Entry point. Parses argv for optional --cwd / --skills / --mcp
// flags, discovers skills + connects MCP servers if configured,
// seeds the conversation with the user's prompt, invokes the graph,
// closes MCP connections cleanly.
//
//   bun run src/index.ts "explain quicksort"
//   bun run src/index.ts --cwd /some/repo "what does this project do?"
//   bun run src/index.ts --skills ~/.claude/skills "use the X skill on Y"
//   bun run src/index.ts --mcp ./mcp.json "search the docs for foo"
//   echo "explain quicksort" | bun run src/index.ts --cwd /some/repo
//
// Resolution priority for each:
//   workingDir: --cwd     > WORKING_DIR env > process.cwd()
//   skillsDir:  --skills  > SKILLS_DIR env  > (none — no skills loaded)
//   mcpConfig:  --mcp     > MCP_CONFIG env  > (none — no MCP servers)

import { resolve } from 'node:path'
import { graph } from './graph.ts'
import { discoverSkills } from './skills/loader.ts'
import { loadMCP } from './mcp/client.ts'
import { registerMcp } from './tools/index.ts'

interface ParsedArgs {
  workingDir?: string
  skillsDir?: string
  mcpConfig?: string
  prompt: string
}

const KNOWN_FLAGS = ['--cwd', '--skills', '--mcp'] as const

function parseArgs(argv: string[]): ParsedArgs {
  const rest: string[] = []
  let workingDir: string | undefined
  let skillsDir: string | undefined
  let mcpConfig: string | undefined

  function takeValue(flag: string, i: number): string {
    const v = argv[i + 1]
    if (v === undefined || v.startsWith('--')) {
      throw new Error(`${flag} requires a value`)
    }
    return v
  }

  function takeInlineValue(flag: string, arg: string): string {
    const v = arg.slice(flag.length + 1)
    if (v.length === 0) throw new Error(`${flag}= requires a value`)
    return v
  }

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!
    if (a === '--cwd') {
      workingDir = takeValue('--cwd', i)
      i++
    } else if (a.startsWith('--cwd=')) {
      workingDir = takeInlineValue('--cwd', a)
    } else if (a === '--skills') {
      skillsDir = takeValue('--skills', i)
      i++
    } else if (a.startsWith('--skills=')) {
      skillsDir = takeInlineValue('--skills', a)
    } else if (a === '--mcp') {
      mcpConfig = takeValue('--mcp', i)
      i++
    } else if (a.startsWith('--mcp=')) {
      mcpConfig = takeInlineValue('--mcp', a)
    } else if (a.startsWith('--')) {
      throw new Error(
        `Unknown flag: ${a}. Known flags: ${KNOWN_FLAGS.join(', ')}`,
      )
    } else {
      rest.push(a)
    }
  }

  return { workingDir, skillsDir, mcpConfig, prompt: rest.join(' ').trim() }
}

async function readStdin(): Promise<string> {
  if (process.stdin.isTTY) return ''
  const chunks: string[] = []
  for await (const chunk of process.stdin) chunks.push(chunk.toString())
  return chunks.join('').trim()
}

async function main(): Promise<void> {
  let parsed: ParsedArgs
  try {
    parsed = parseArgs(process.argv.slice(2))
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err))
    console.error(
      'Usage: bun run src/index.ts [--cwd <dir>] [--skills <dir>] [--mcp <config.json>] "<prompt>"',
    )
    process.exit(2)
  }

  const prompt = parsed.prompt.length > 0 ? parsed.prompt : await readStdin()

  if (prompt.length === 0) {
    console.error(
      'Usage: bun run src/index.ts [--cwd <dir>] [--skills <dir>] [--mcp <config.json>] "<prompt>"',
    )
    process.exit(1)
  }

  const workingDir = resolve(
    parsed.workingDir ?? process.env.WORKING_DIR ?? process.cwd(),
  )

  const skillsDirRaw = parsed.skillsDir ?? process.env.SKILLS_DIR
  const skills = skillsDirRaw
    ? await discoverSkills(resolve(skillsDirRaw))
    : []

  const mcpConfigRaw = parsed.mcpConfig ?? process.env.MCP_CONFIG
  const mcp = mcpConfigRaw ? await loadMCP(resolve(mcpConfigRaw)) : null
  if (mcp) registerMcp(mcp.tools, mcp.handlers)

  console.error(
    `[graph-harness] workingDir=${workingDir}` +
    (skills.length > 0
      ? ` skills=[${skills.map((s) => s.name).join(', ')}]`
      : '') +
    (mcp ? ` mcp=[${Object.keys(mcp.tools).join(', ')}]` : ''),
  )

  try {
    await graph.invoke({
      workingDir,
      skills,
      messages: [{ role: 'user', content: prompt }],
    })
  } finally {
    if (mcp) await mcp.close()
  }
}

await main()
