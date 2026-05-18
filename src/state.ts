// Shared graph state.
//
// Channels:
//
//   workingDir       — root the agent is confined to. Set once at
//                      invoke() time; never overwritten. Tools jail
//                      to this via safeResolve.
//   skills           — list of discovered skills (frontmatter only).
//                      Read at startup; doesn't change mid-run.
//                      Agent sees the names+descriptions in the
//                      system prompt; loads bodies via read_skill.
//   messages         — full conversation history. Append-only via
//                      the reducer.
//   pendingToolCalls — set by agent, drained by tools.
//   output           — final text from the last assistant turn.

import { Annotation } from '@langchain/langgraph'
import type { ModelMessage } from 'ai'
import type { PendingToolCall } from './hooks/pre-tool.ts'
import type { Skill } from './skills/loader.ts'

export const GraphState = Annotation.Root({
  workingDir: Annotation<string>({
    reducer: (_, v) => v,
    default: () => process.cwd(),
  }),

  skills: Annotation<Skill[]>({
    reducer: (_, v) => v,
    default: () => [],
  }),

  messages: Annotation<ModelMessage[]>({
    reducer: (prev, next) => prev.concat(next),
    default: () => [],
  }),

  pendingToolCalls: Annotation<PendingToolCall[]>({
    reducer: (_, v) => v,
    default: () => [],
  }),

  output: Annotation<string | null>({
    reducer: (_, v) => v,
    default: () => null,
  }),
})

export type GraphStateType = typeof GraphState.State
