// String-replace edit. Same shape as Claude Code's Edit tool.
//
// Path is resolved against ctx.workingDir; edits outside the wd
// are refused. See _path.ts.

import { tool } from 'ai'
import { z } from 'zod'
import { readFileSync, writeFileSync } from 'node:fs'
import { safeResolve } from './_path.ts'
import type { ToolContext } from './index.ts'

export const inputSchema = z.object({
  path: z.string().describe('Path to the file to edit (relative to wd)'),
  old_string: z.string().describe(
    'Exact text to find. Must include enough surrounding context to ' +
    'be unique in the file (unless replace_all is true).',
  ),
  new_string: z.string().describe('Text to replace old_string with'),
  replace_all: z.boolean().optional().describe(
    'If true, replace every occurrence of old_string instead of ' +
    'requiring uniqueness. Default false.',
  ),
})

export const editFile = tool({
  description:
    'Replace a snippet in a file. old_string must match the file ' +
    'exactly (whitespace included) and must be unique unless ' +
    'replace_all is set. Use this for changes to existing files; ' +
    'use write_file for new files or full rewrites.',
  inputSchema,
})

export async function editFileHandler(
  input: z.infer<typeof inputSchema>,
  ctx: ToolContext,
): Promise<string> {
  if (input.old_string.length === 0) {
    throw new Error('old_string is empty — use write_file for new files')
  }
  if (input.old_string === input.new_string) {
    throw new Error('old_string and new_string are identical — no-op')
  }

  const abs = safeResolve(ctx.workingDir, input.path)
  const content = readFileSync(abs, 'utf8')
  const firstIdx = content.indexOf(input.old_string)
  if (firstIdx === -1) {
    throw new Error(`old_string not found in ${input.path}`)
  }

  if (input.replace_all) {
    const count = content.split(input.old_string).length - 1
    const next = content.split(input.old_string).join(input.new_string)
    writeFileSync(abs, next)
    return `replaced ${count} occurrence(s) in ${input.path}`
  }

  const secondIdx = content.indexOf(input.old_string, firstIdx + input.old_string.length)
  if (secondIdx !== -1) {
    throw new Error(
      `old_string appears multiple times in ${input.path} — ` +
      `add more surrounding context to make it unique, or set replace_all=true`,
    )
  }

  const next = content.replace(input.old_string, input.new_string)
  writeFileSync(abs, next)
  return `edited ${input.path}`
}
