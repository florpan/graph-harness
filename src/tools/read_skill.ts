// Load the body of a named skill on demand.
//
// Skills are discovered at startup (src/skills/loader.ts) and their
// frontmatter (name + description) is shown to the agent in the
// system prompt. The body — the actual content — is loaded only
// when the agent explicitly fetches it via this tool. That's the
// progressive-disclosure trick: zero context cost for unused skills,
// full body for the ones the agent decides matter.

import { tool } from 'ai'
import { z } from 'zod'
import { readSkillBody } from '../skills/loader.ts'
import type { ToolContext } from './index.ts'

export const inputSchema = z.object({
  name: z.string().describe(
    'Exact name of the skill to load (must match one of the listed skills)',
  ),
})

export const readSkill = tool({
  description:
    'Load the full body of a named skill. The list of available ' +
    'skills (with short descriptions) is in your system prompt; ' +
    'use this tool to read the body of any one when you need its ' +
    'guidance.',
  inputSchema,
})

export async function readSkillHandler(
  input: z.infer<typeof inputSchema>,
  ctx: ToolContext,
): Promise<string> {
  const skill = ctx.skills.find((s) => s.name === input.name)
  if (!skill) {
    const available = ctx.skills.map((s) => s.name).join(', ')
    throw new Error(
      `Unknown skill: '${input.name}'. ` +
      (available.length > 0
        ? `Available: ${available}`
        : 'No skills are loaded in this run.'),
    )
  }
  return readSkillBody(skill)
}
