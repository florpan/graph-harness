// Terminal node. Writes the final assistant text to stdout.

import type { GraphStateType } from '../state.ts'

export async function done(state: GraphStateType): Promise<Partial<GraphStateType>> {
  if (state.output === null) {
    throw new Error(
      'done node reached with no output — the agent must produce a ' +
      'final text message (not just tool calls) before terminating.',
    )
  }
  process.stdout.write(state.output + '\n')
  return {}
}
