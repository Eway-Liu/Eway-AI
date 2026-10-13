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
export function getTokenServerAddress(group?: string | null): string {
  let groupAddress: string | undefined
  switch (group?.trim().toLowerCase()) {
    case 'openai':
      groupAddress = import.meta.env.VITE_OPENAI_BASE_URL
      break
    case 'deepseek':
      groupAddress = import.meta.env.VITE_DEEPSEEK_BASE_URL
      break
    case 'claude':
      groupAddress = import.meta.env.VITE_CLAUDE_BASE_URL
      break
  }
  if (groupAddress) return groupAddress.replace(/\/+$/, '')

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
  apiKey: string,
  group?: string | null
): string {
  const serverAddress = getTokenServerAddress(group)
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
