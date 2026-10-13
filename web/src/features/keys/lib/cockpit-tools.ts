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
import {
  getTokenServerAddress,
  getTokenAPIType,
  fetchTokenModels,
} from './api-key-links'

// Image input verified against the configured upstreams; extend after testing.
const visionModels = new Set([
  'gpt-5.6-sol',
  'gpt-5.6-terra',
  'gpt-6-astra',
  'deepseek-flash',
])

export function buildCockpitToolsURL(
  tokenKey: string,
  tokenName: string,
  models: string[] = []
): string {
  const apiKey = tokenKey.startsWith('sk-') ? tokenKey : `sk-${tokenKey}`
  const serverAddress = getTokenServerAddress(models)
  const params = new URLSearchParams()

  if (getTokenAPIType(models) === 'claude') {
    const defaultModel =
      models.find((model) => model.toLowerCase().includes('sonnet')) ||
      models[0]
    const extraEnv: Record<string, string> = {}
    if (defaultModel) {
      extraEnv.ANTHROPIC_MODEL = defaultModel
      for (const family of ['sonnet', 'opus', 'haiku']) {
        extraEnv[`ANTHROPIC_DEFAULT_${family.toUpperCase()}_MODEL`] =
          models.find((model) => model.toLowerCase().includes(family)) ||
          defaultModel
      }
    }
    params.set('provider', 'claude')
    params.set(
      'token',
      JSON.stringify({
        auth_mode: 'api_key',
        api_key: apiKey,
        name: tokenName,
        api_base_url: serverAddress,
        api_provider_name: 'Eway Claude',
        api_key_field: 'ANTHROPIC_AUTH_TOKEN',
        api_model_catalog: models,
        api_extra_env: extraEnv,
      })
    )
    params.set('api_base_url', serverAddress)
    params.set('auto_import', 'false')
    params.set('activate', 'false')
    return `cockpit-tools://import?${params.toString()}`
  }

  params.set('provider', 'codex')
  params.set(
    'token',
    JSON.stringify({
      auth_mode: 'apikey',
      OPENAI_API_KEY: apiKey,
      account_name: tokenName,
    })
  )
  if (models.length > 0) {
    // Cockpit 1.3.53's auth.json importer drops the model catalog. A batch
    // inside the external-import items uses its complete-account importer.
    params.set(
      'token',
      JSON.stringify({
        provider: 'codex',
        items: [
          [
            {
              id: '',
              email: '',
              auth_mode: 'apikey',
              openai_api_key: apiKey,
              account_name: tokenName,
              api_base_url: `${serverAddress}/v1`,
              api_provider_mode: 'custom',
              api_provider_id: 'cockpit_api',
              api_provider_name: 'Cockpit Api',
              api_wire_api: 'responses',
              api_model_catalog: models,
              api_model_vision_support: Object.fromEntries(
                models
                  .filter((model) => visionModels.has(model))
                  .map((model) => [model, true])
              ),
              api_sync_model_catalog_to_codex: true,
              tokens: { id_token: '', access_token: '' },
              created_at: 0,
              last_used: 0,
            },
          ],
        ],
      })
    )
  }
  params.set('api_base_url', `${serverAddress}/v1`)
  params.set('auto_import', 'true')
  params.set('activate', 'false')

  return `cockpit-tools://import?${params.toString()}`
}

export async function fetchCockpitToolsURL(
  tokenKey: string,
  tokenName: string
): Promise<string> {
  return buildCockpitToolsURL(
    tokenKey,
    tokenName,
    await fetchTokenModels(tokenKey)
  )
}
