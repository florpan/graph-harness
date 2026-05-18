// Provider abstraction. Today: Anthropic only. Adding OpenAI / Google /
// Ollama is a 3-line change here — install @ai-sdk/<provider>, import its
// `create*` factory, add a case below. The rest of the graph never has
// to care.
//
// We pass the API key explicitly via `createAnthropic({ apiKey })` rather
// than relying on the provider's convention of auto-reading
// ANTHROPIC_API_KEY / OPENAI_API_KEY / etc. from process.env. Generic
// LLM_API_KEY keeps the env interface flat — same variable regardless of
// which provider you point LLM_PROVIDER at.

import { createAnthropic } from '@ai-sdk/anthropic'
import type { LanguageModel } from 'ai'

export function getModel(): LanguageModel {
  const provider = process.env.LLM_PROVIDER ?? 'anthropic'
  const modelId = process.env.LLM_MODEL ?? defaultModel(provider)
  const apiKey = requireApiKey(provider)

  switch (provider) {
    case 'anthropic':
      return createAnthropic({ apiKey })(modelId)
    default:
      throw new Error(
        `Unknown LLM_PROVIDER: ${provider}. ` +
        `Add a case in src/llm.ts (and install @ai-sdk/${provider}).`,
      )
  }
}

function requireApiKey(provider: string): string {
  const key = process.env.LLM_API_KEY
  if (!key || key.length === 0) {
    throw new Error(
      `LLM_API_KEY is not set. Add it to .env (or your shell env) ` +
      `with a key valid for provider '${provider}'.`,
    )
  }
  return key
}

function defaultModel(provider: string): string {
  switch (provider) {
    case 'anthropic': return 'claude-sonnet-4-6'
    case 'openai':    return 'gpt-4o'
    default:          return ''
  }
}
