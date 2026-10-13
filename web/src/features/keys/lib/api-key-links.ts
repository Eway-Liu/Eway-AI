/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
export function getTokenAPIType(
  models: string[]
): 'claude' | 'openai' | 'deepseek' | null {
  if (models.length === 0) return null
  const types = new Set(
    models.map((model) => {
      const id = model.trim().toLowerCase()
      if (id.startsWith('claude-')) return 'claude'
      if (id.startsWith('deepseek-')) return 'deepseek'
      if (/^(gpt-|chatgpt-|o[134](?:-|$))/.test(id)) return 'openai'
      return null
    })
  )
  return types.size === 1 ? [...types][0] : null
}

export function getTokenServerAddress(models: string[] = []): string {
  let modelAddress: string | undefined
  switch (getTokenAPIType(models)) {
    case 'openai':
      modelAddress = import.meta.env.VITE_OPENAI_BASE_URL
      break
    case 'deepseek':
      modelAddress = import.meta.env.VITE_DEEPSEEK_BASE_URL
      break
    case 'claude':
      modelAddress = import.meta.env.VITE_CLAUDE_BASE_URL
      break
  }
  if (modelAddress) return modelAddress.replace(/\/+$/, '')

  try {
    const raw = localStorage.getItem('status')
    const status = raw ? JSON.parse(raw) : null
    if (typeof status?.server_address === 'string' && status.server_address) {
      return status.server_address.replace(/\/+$/, '')
    }
  } catch {
    /* empty */
  }
  return window.location.origin
}

export function buildCCSwitchURL(
  app: string,
  name: string,
  models: Record<string, string>,
  apiKey: string
): string {
  const serverAddress = getTokenServerAddress(
    Object.values(models).filter(Boolean)
  )
  const endpoint = app === 'codex' ? `${serverAddress}/v1` : serverAddress
  const params = new URLSearchParams()
  params.set('resource', 'provider')
  params.set('app', app)
  params.set('name', name)
  params.set('endpoint', endpoint)
  params.set('apiKey', apiKey)
  for (const [k, v] of Object.entries(models)) {
    if (v) params.set(k, v)
  }
  params.set('homepage', serverAddress)
  params.set('enabled', 'true')
  return `ccswitch://v1/import?${params.toString()}`
}

export async function fetchTokenModels(tokenKey: string): Promise<string[]> {
  const apiKey = tokenKey.startsWith('sk-') ? tokenKey : `sk-${tokenKey}`
  // Use this site's token-authenticated endpoint, not the signed-in user's
  // model list; group and token model restrictions remain enforced by the API.
  const response = await fetch('/v1/models', {
    headers: { Authorization: `Bearer ${apiKey}` },
    credentials: 'omit',
    cache: 'no-store',
    signal: AbortSignal.timeout(20000),
  })
  if (!response.ok) {
    throw new Error(`Failed to fetch models (HTTP ${response.status})`)
  }
  const body = (await response.json()) as { data?: unknown } | null
  if (!Array.isArray(body?.data)) throw new Error('Invalid model list')
  const models = [
    ...new Set(
      body.data.flatMap((model: unknown) => {
        if (
          !model ||
          typeof model !== 'object' ||
          !('id' in model) ||
          typeof model.id !== 'string'
        ) {
          return []
        }
        const id = model.id.trim()
        return id ? [id] : []
      })
    ),
  ]
  if (models.length === 0) throw new Error('No available models')
  return models
}
