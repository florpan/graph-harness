// Search file contents with a regex. Search base is the working dir
// (or a subdirectory of it if `path` is supplied) — never escapes wd.

import { tool } from 'ai'
import { z } from 'zod'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { safeResolve } from './_path.ts'
import type { ToolContext } from './index.ts'

const MAX_MATCHES = 200

export const inputSchema = z.object({
  pattern: z.string().describe('Regex pattern to search for'),
  path: z.string().optional().describe(
    'Base directory to search from (relative to working directory). ' +
    'Defaults to the working directory itself.',
  ),
  glob: z.string().optional().describe(
    'Restrict search to files matching this glob (e.g. "**/*.ts"). ' +
    'Default: all files recursively.',
  ),
  case_insensitive: z.boolean().optional().describe(
    'Match case-insensitively. Default false.',
  ),
})

export const grep = tool({
  description:
    'Search file contents with a regex. Returns matches as ' +
    '`<path>:<line>:<content>` (one per line). Capped at ' +
    `${MAX_MATCHES} matches — narrow your pattern or glob if needed.`,
  inputSchema,
})

export async function grepHandler(
  input: z.infer<typeof inputSchema>,
  ctx: ToolContext,
): Promise<string> {
  const base = input.path
    ? safeResolve(ctx.workingDir, input.path)
    : ctx.workingDir
  const fileGlob = input.glob ?? '**/*'
  const re = new RegExp(input.pattern, input.case_insensitive ? 'i' : '')

  const g = new Bun.Glob(fileGlob)
  const matches: string[] = []

  for await (const rel of g.scan({ cwd: base, onlyFiles: true })) {
    let content: string
    try {
      content = readFileSync(join(base, rel), 'utf8')
    } catch {
      continue
    }

    const lines = content.split('\n')
    for (let i = 0; i < lines.length; i++) {
      if (re.test(lines[i]!)) {
        matches.push(`${rel}:${i + 1}:${lines[i]}`)
        if (matches.length >= MAX_MATCHES) break
      }
    }
    if (matches.length >= MAX_MATCHES) break
  }

  if (matches.length === 0) return `(no matches for /${input.pattern}/)`
  const note = matches.length >= MAX_MATCHES
    ? `\n(truncated at ${MAX_MATCHES} — narrow your pattern or glob)`
    : ''
  return matches.join('\n') + note
}
