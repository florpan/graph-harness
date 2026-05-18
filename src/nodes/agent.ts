// One LLM turn. Returns tool calls without executing them — the
// tools node runs them in B2 fashion.
//
// System prompt is built per call so working dir + skills list end
// up in it. Skills list is short (name + description per skill);
// bodies are fetched on demand by read_skill.

import { generateText, stepCountIs } from 'ai'
import { getModel } from '../llm.ts'
import { getTools } from '../tools/index.ts'
import { formatSkillsForPrompt } from '../skills/loader.ts'
import type { GraphStateType } from '../state.ts'

const BASE_SYSTEM =
  'You are a coding agent. You have tools to read, write, and edit ' +
  'files, list files by glob, search file contents with regex, and ' +
  'run shell commands. Inspect the codebase before making changes.'

export async function agent(state: GraphStateType): Promise<Partial<GraphStateType>> {
  const systemPrompt = [
    BASE_SYSTEM,
    `Working directory: ${state.workingDir}`,
    'All file paths passed to tools are resolved relative to this ' +
    'directory. Paths that escape it will be refused.',
    formatSkillsForPrompt(state.skills),
  ]
    .filter((s) => s.length > 0)
    .join('\n\n')

  const res = await generateText({
    model: getModel(),
    system: systemPrompt,
    messages: state.messages,
    tools: getTools(),
    stopWhen: stepCountIs(1),
  })

  const calls = res.toolCalls.map((c) => c.toolName).join(', ')
  console.error(
    `[agent] finish=${res.finishReason}` +
    (calls ? ` calls=[${calls}]` : '') +
    ` in=${res.usage.inputTokens ?? 0} out=${res.usage.outputTokens ?? 0}` +
    (res.usage.cachedInputTokens ? ` cached=${res.usage.cachedInputTokens}` : ''),
  )

  return {
    messages: res.response.messages,
    pendingToolCalls: res.toolCalls.map((c) => ({
      toolCallId: c.toolCallId,
      toolName: c.toolName,
      input: c.input,
    })),
    output: res.text.length > 0 ? res.text : null,
  }
}
