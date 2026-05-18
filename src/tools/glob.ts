// Enumerate files matching a pattern. Search base defaults to the
// working directory; if the agent passes an explicit `path`, it's
// resolved against the wd and confined to it (no escaping via ../).

import { tool } from 'ai'
import { z } from 'zod'
import { safeResolve } from './_path.ts'
import type { ToolContext } from './index.ts'

const MAX_RESULTS = 1000

export const inputSchema = z.object({
  pattern: z.string().describe(
    'Glob pattern, e.g. "**/*.ts" or "src/**/*.{ts,tsx}"',
  ),
  path: z.string().optional().describe(
    'Base directory to search from (relative to working directory). ' +
    'Defaults to the working directory itself.',
  ),
})

export const glob = tool({
  description:
    'List files matching a glob pattern. Returns paths relative to ' +
    `the search base, one per line. Capped at ${MAX_RESULTS} results — ` +
    'narrow the pattern if you need fewer.',
  inputSchema,
})

export async function globHandler(
  input: z.infer<typeof inputSchema>,
  ctx: ToolContext,
): Promise<string> {
  const base = input.path
    ? safeResolve(ctx.workingDir, input.path)
    : ctx.workingDir
  const g = new Bun.Glob(input.pattern)

  const matches: string[] = []
  for await (const m of g.scan({ cwd: base, onlyFiles: true })) {
    matches.push(m)
    if (matches.length >= MAX_RESULTS) break
  }

  if (matches.length === 0) return `(no matches for ${input.pattern})`
  const note = matches.length >= MAX_RESULTS
    ? `\n(truncated at ${MAX_RESULTS} — narrow your pattern)`
    : ''
  return matches.join('\n') + note
}
