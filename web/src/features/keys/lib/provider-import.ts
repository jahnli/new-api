export const providerImportApps = {
  Codex: { label: 'ChatGPT', defaultName: 'My ChatGPT' },
  Claude: { label: 'Claude', defaultName: 'My Claude' },
  Gemini: { label: 'Gemini', defaultName: 'My Gemini' },
  DeepSeek: { label: 'DeepSeek Harness', defaultName: 'My DeepSeek' },
} as const

export const harnessProtocols = {
  responses: { apiFormat: 'openai_responses', path: '/v1' },
  chat: { apiFormat: 'openai_chat', path: '/v1' },
  anthropic: { apiFormat: 'anthropic', path: '' },
} as const

export type HarnessProtocol = keyof typeof harnessProtocols
export const defaultHarnessProtocol: HarnessProtocol = 'responses'

export function getImportServerRoot(serverAddress: string): string | null {
  let address: URL
  try {
    address = new URL(serverAddress)
  } catch {
    return null
  }
  if (
    !['https:', 'http:'].includes(address.protocol) ||
    address.username ||
    address.password ||
    address.search ||
    address.hash
  ) {
    return null
  }

  const path = address.pathname
    .replace(/\/+$/, '')
    .replace(/\/(?:v1|v1beta)$/, '')
  return address.origin + path
}
