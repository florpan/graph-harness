// Run the pending tool calls. Pre-hook each one (may refuse or
// rewrite), dispatch to the handler if proceeding, pack everything
// into a single tool-result message appended to the conversation.
//
// Multiple tool calls in one turn are executed sequentially here.
// Parallelizing is a future optimization — wrap the inner work in
// Promise.all once we trust the handlers to be side-effect-isolated.

import type { ModelMessage, ToolResultPart } from 'ai'
import { getHandlers } from '../tools/index.ts'
import type { ToolContext } from '../tools/index.ts'
import { preToolHook } from '../hooks/pre-tool.ts'
import type { GraphStateType } from '../state.ts'

export async function toolsNode(state: GraphStateType): Promise<Partial<GraphStateType>> {
  const ctx: ToolContext = { workingDir: state.workingDir, skills: state.skills }
  const handlers = getHandlers()
  const resultParts: ToolResultPart[] = []

  for (const call of state.pendingToolCalls) {
    const decision = await preToolHook(call)

    if (!decision.proceed) {
      console.error(`[tools] ${call.toolName} REFUSED: ${decision.reason}`)
      resultParts.push({
        type: 'tool-result',
        toolCallId: call.toolCallId,
        toolName: call.toolName,
        output: { type: 'text', value: `Refused: ${decision.reason}` },
      })
      continue
    }

    const input = decision.input ?? call.input
    const handler = handlers[call.toolName]

    if (!handler) {
      console.error(`[tools] ${call.toolName} UNKNOWN`)
      resultParts.push({
        type: 'tool-result',
        toolCallId: call.toolCallId,
        toolName: call.toolName,
        output: { type: 'text', value: `Unknown tool: ${call.toolName}` },
      })
      continue
    }

    try {
      const out = await handler(input, ctx)
      console.error(`[tools] ${call.toolName} ok (${out.length} chars)`)
      resultParts.push({
        type: 'tool-result',
        toolCallId: call.toolCallId,
        toolName: call.toolName,
        output: { type: 'text', value: out },
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      console.error(`[tools] ${call.toolName} ERROR: ${msg}`)
      resultParts.push({
        type: 'tool-result',
        toolCallId: call.toolCallId,
        toolName: call.toolName,
        output: { type: 'text', value: `Error: ${msg}` },
      })
    }
  }

  const toolMessage: ModelMessage = { role: 'tool', content: resultParts }

  return {
    messages: [toolMessage],
    pendingToolCalls: [],
  }
}
