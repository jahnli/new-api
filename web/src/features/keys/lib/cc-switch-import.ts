import {
  defaultHarnessProtocol,
  harnessProtocols,
  type HarnessProtocol,
} from './provider-import'

export function buildCCSwitchURL(
  app: string,
  name: string,
  models: Record<string, string>,
  apiKey: string,
  serverAddress = window.location.origin,
  protocol: HarnessProtocol = defaultHarnessProtocol
): string {
  let endpoint = app === 'codex' ? `${serverAddress}/v1` : serverAddress
  const params = new URLSearchParams()
  params.set('resource', 'provider')
  params.set('app', app)
  params.set('name', name)
  if (app === 'dsh') {
    const { apiFormat, path } = harnessProtocols[protocol]
    params.set('apiFormat', apiFormat)
    endpoint = serverAddress + path
  }
  params.set('endpoint', endpoint)
  params.set('apiKey', apiKey)
  for (const [key, value] of Object.entries(models)) {
    if (value) params.set(key, value)
  }
  params.set('homepage', serverAddress)
  params.set('enabled', 'true')
  return `ccswitch://v1/import?${params.toString()}`
}
