// Read a file and return it with line numbers (cat -n style).
//
// Path is resolved against ctx.workingDir; reads outside the wd
// are refused by safeResolve.

import { tool } from 'ai'
import { z } from 'zod'
import { readFileSync } from 'node:fs'
import { safeResolve } from './_path.ts'
import type { ToolContext } from './index.ts'

export const inputSchema = z.object({
  path: z.string().describe('Path to the file (relative to the working directory)'),
})

export const readFile = tool({
  description:
    'Read a file from disk. Returns the contents prefixed with line ' +
    'numbers in `<line-number>\\t<content>` format. Use this to ' +
    'inspect existing code before editing.',
  inputSchema,
})

export async function readFileHandler(
  input: z.infer<typeof inputSchema>,
  ctx: ToolContext,
): Promise<string> {
  const abs = safeResolve(ctx.workingDir, input.path)
  const content = readFileSync(abs, 'utf8')
  return content
    .split('\n')
    .map((line, i) => `${i + 1}\t${line}`)
    .join('\n')
}
