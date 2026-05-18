// Graph wiring. Pattern B2 — agent and tools as separate nodes,
// conditional edge between them, the model loop happens at the
// GRAPH layer (not inside the AI SDK).
//
//   START → agent → has tool calls? ─── yes ──→ tools ──→ agent → ...
//                                  └── no ───→ done → END
//
// Hooks live in the tools node (PreToolUse runs there). Aborts can
// be wired by adding state.abort flag and routing agent→done when
// it's set. Replay / inspection works because every transition is
// LangGraph-visible.
//
// Next steps when we add more tools (edit_file, glob, grep, bash):
// drop them into src/tools/, register in tools/index.ts. The graph
// itself doesn't change.

import { StateGraph, START, END } from '@langchain/langgraph'
import { GraphState, type GraphStateType } from './state.ts'
import { agent } from './nodes/agent.ts'
import { toolsNode } from './nodes/tools.ts'
import { done } from './nodes/done.ts'

function routeAfterAgent(state: GraphStateType): 'tools' | 'done' {
  return state.pendingToolCalls.length > 0 ? 'tools' : 'done'
}

export const graph = new StateGraph(GraphState)
  .addNode('agent', agent)
  .addNode('tools', toolsNode)
  .addNode('done', done)
  .addEdge(START, 'agent')
  .addConditionalEdges('agent', routeAfterAgent, ['tools', 'done'])
  .addEdge('tools', 'agent')
  .addEdge('done', END)
  .compile()
