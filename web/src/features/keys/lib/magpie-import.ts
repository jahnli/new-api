import {
  defaultHarnessProtocol,
  getImportServerRoot,
  harnessProtocols,
  type HarnessProtocol,
} from './provider-import'

export const magpieApps = ['Codex', 'Claude', 'Gemini', 'DeepSeek'] as const
export type MagpieApp = (typeof magpieApps)[number]

const protocols = {
  Codex: 'responses',
  Claude: 'anthropic',
  Gemini: 'gemini',
} as const

export function buildMagpieImportUrl(options: {
  serverAddress: string
  tokenId: number
  fullKey: string
  name: string
  app: MagpieApp
  model: string
  protocol?: HarnessProtocol
}): string | null {
  const root = getImportServerRoot(options.serverAddress)
  if (!root) return null
  // Include the gateway path so installations sharing a host get distinct IDs.
  let siteHash = 0
  for (let i = 0; i < root.length; i++) {
    siteHash = (Math.imul(siteHash, 31) + root.charCodeAt(i)) >>> 0
  }
  const protocol =
    options.app === 'DeepSeek'
      ? (options.protocol ?? defaultHarnessProtocol)
      : protocols[options.app]
  const path =
    protocol === 'gemini' ? '/v1beta' : harnessProtocols[protocol].path
  const providerId = `gateway-${siteHash.toString(36)}-${options.tokenId}`
  const params = new URLSearchParams({
    id: options.app === 'DeepSeek' ? `${providerId}-dsh` : providerId,
    name: options.name.trim(),
    [protocol]: root + path,
    models: options.model,
    key: options.fullKey,
  })
  return `magpie://import?${params.toString()}`
}
