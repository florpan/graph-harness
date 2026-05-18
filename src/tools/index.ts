// Tool registry. Two parallel maps:
//
//   `tools`    — what the LLM sees (description + schema, no execute).
//                Passed to generateText so the model knows what to call.
//   `handlers` — what the tools node actually runs. Called manually
//                after the pre-tool hook decides whether to proceed.
//
// Two sources feed the maps:
//
//   - **Native** tools defined in this directory (read_file, edit_file,
//     glob, grep, bash, read_skill, write_file). Static.
//   - **MCP** tools loaded at startup from a config file (src/mcp/
//     client.ts). Dynamic — discovered when graph-harness starts up if
//     the user passed --mcp, registered here via registerMcp().
//
// Consumers use getTools() / getHandlers() to read the merged maps
// rather than the bare exports — that's how MCP additions become
// visible without each consumer re-importing.

import type { Tool } from 'ai'
import { readFile, readFileHandler } from './read_file.ts'
import { writeFile, writeFileHandler } from './write_file.ts'
import { editFile, editFileHandler } from './edit_file.ts'
import { glob, globHandler } from './glob.ts'
import { grep, grepHandler } from './grep.ts'
import { bash, bashHandler } from './bash.ts'
import { readSkill, readSkillHandler } from './read_skill.ts'
import type { Skill } from '../skills/loader.ts'

export interface ToolContext {
  workingDir: string
  skills: Skill[]
}

export type ToolHandler = (input: any, ctx: ToolContext) => Promise<string>

const nativeTools: Record<string, Tool> = {
  read_file: readFile,
  write_file: writeFile,
  edit_file: editFile,
  glob,
  grep,
  bash,
  read_skill: readSkill,
}

const nativeHandlers: Record<string, ToolHandler> = {
  read_file: readFileHandler,
  write_file: writeFileHandler,
  edit_file: editFileHandler,
  glob: globHandler,
  grep: grepHandler,
  bash: bashHandler,
  read_skill: readSkillHandler,
}

let mcpTools: Record<string, Tool> = {}
let mcpHandlers: Record<string, ToolHandler> = {}

export function registerMcp(
  tools: Record<string, Tool>,
  handlers: Record<string, ToolHandler>,
): void {
  mcpTools = tools
  mcpHandlers = handlers
}

export function getTools(): Record<string, Tool> {
  return { ...nativeTools, ...mcpTools }
}

export function getHandlers(): Record<string, ToolHandler> {
  return { ...nativeHandlers, ...mcpHandlers }
}
