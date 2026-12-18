import type { LogOtherData } from '../types'

const chatPaths = new Set([
  '/v1/messages',
  '/v1/responses',
  '/v1/responses/compact',
  '/v1/chat/completions',
  '/v1/completions',
  '/pg/chat/completions',
])

const incomingFormats = new Map([
  ['claude', '/v1/messages'],
  ['claude messages', '/v1/messages'],
  ['openai_responses', '/v1/responses'],
  ['openai_responses_compaction', '/v1/responses'],
  ['openai responses', '/v1/responses'],
  ['openai', 'OpenAI Chat Completions'],
  ['openai compatible', 'OpenAI Chat Completions'],
  ['gemini', 'Google Gemini'],
  ['google gemini', 'Google Gemini'],
])

function isClaudeModel(modelName: string): boolean {
  const model = modelName.trim().split('/').at(-1) ?? ''
  return /^(?:(?:[a-z]+\.)?anthropic\.)?claude(?:[-_.\d]|$)/i.test(model)
}

export function getMismatchedClient(
  client: string | undefined,
  modelName: string | undefined
): string | undefined {
  if (!client || !modelName) return undefined
  // Generic HTTP agents and custom model aliases are ambiguous.
  const app = client
    .split('/', 1)[0]
    .trim()
    .toLowerCase()
    .replaceAll(/[_ ]/g, '-')
  if (app === 'claude-cli' || app === 'claude-code' || app === 'claudecode') {
    const model = modelName.trim().split('/').at(-1) ?? ''
    return /^gpt(?:[-_.\d]|$)/i.test(model) ? 'Claude Code' : undefined
  }
  if (/^codex(?:-desktop|-cli|-cli-rs|-vscode|-sdk|-sdk-ts)?$/.test(app)) {
    return isClaudeModel(modelName) ? 'Codex' : undefined
  }
  return undefined
}

export interface ProtocolMismatch {
  model: string
  current: string
  expected: string
}

export function getIncomingRelayFormat(
  other: LogOtherData | null,
  fallback?: string
): string | undefined {
  // Only the first format describes the client, before upstream conversion.
  const chain = other?.request_conversion
  const format = Array.isArray(chain) ? chain.find(Boolean) : undefined
  if (typeof format === 'string' && format.trim()) return format.trim()
  return fallback?.trim() || undefined
}

// Use the incoming protocol, as in RequestNoticeOptions.currentProtocol.
// Dedicated media, embedding and other non-chat routes have their own APIs.
export function getProtocolMismatch(
  modelName: string,
  other: LogOtherData | null,
  relayFormat = getIncomingRelayFormat(other)
): ProtocolMismatch | undefined {
  const model = modelName?.trim()
  if (!model || other?.is_task) return undefined

  const expected = isClaudeModel(model) ? '/v1/messages' : '/v1/responses'
  let current = other?.request_path?.trim().split('?', 1)[0].replace(/\/$/, '')
  if (current) {
    const geminiChat =
      /^\/v1(?:beta)?\/models\/[^/]+:(?:streamGenerateContent|generateContent)$/
    if (!chatPaths.has(current) && !geminiChat.test(current)) return undefined
  } else if (relayFormat) {
    current = incomingFormats.get(relayFormat.toLowerCase())
  }
  if (!current || current === expected) return undefined
  if (current === '/v1/responses/compact' && expected === '/v1/responses') {
    return undefined
  }
  return { model, current, expected }
}
