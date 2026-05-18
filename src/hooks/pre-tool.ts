// PreToolUse hook seam.
//
// Runs in the tools node, after the agent returns tool calls but
// BEFORE we execute them. The decision is:
//
//   { proceed: true }                 — run with the model's args
//   { proceed: true, input: <new> }   — run, but with rewritten args
//   { proceed: false, reason: '...' } — refuse; the reason goes back
//                                       to the LLM as the tool result
//
// Default is allow-everything. This is the seam where real policy
// goes: refuse `rm -rf /`, sandbox paths to a working dir, redact
// secrets from bash output, rate-limit per provider, etc.

export interface PendingToolCall {
  toolCallId: string
  toolName: string
  input: unknown
}

export type PreToolDecision =
  | { proceed: true; input?: unknown }
  | { proceed: false; reason: string }

export async function preToolHook(_call: PendingToolCall): Promise<PreToolDecision> {
  return { proceed: true }
}
