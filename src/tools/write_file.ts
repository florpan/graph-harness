// Whole-file write. Path is resolved against ctx.workingDir;
// writes outside the wd are refused.

import { tool } from 'ai'
import { z } from 'zod'
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { safeResolve } from './_path.ts'
import type { ToolContext } from './index.ts'

export const inputSchema = z.object({
  path: z.string().describe(
    'Path to the file, relative to the working directory. Created if missing.',
  ),
  content: z.string().describe('Full file contents. Replaces any existing file.'),
})

export const writeFile = tool({
  description:
    'Write content to a file, overwriting any existing content. ' +
    'Creates parent directories if needed. Use for new files or ' +
    'full rewrites; prefer edit_file for small changes to existing files.',
  inputSchema,
})

export async function writeFileHandler(
  input: z.infer<typeof inputSchema>,
  ctx: ToolContext,
): Promise<string> {
  const abs = safeResolve(ctx.workingDir, input.path)
  mkdirSync(dirname(abs), { recursive: true })
  writeFileSync(abs, input.content)
  return `wrote ${input.content.length} chars to ${input.path}`
}
