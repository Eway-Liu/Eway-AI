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
import { afterEach, expect, it, vi } from 'vitest'

import { buildCockpitToolsURL, fetchCockpitToolsURL } from '../cockpit-tools'

afterEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

it('exports Claude Code credentials and available model mappings without Codex fields', () => {
  vi.stubEnv('VITE_CLAUDE_BASE_URL', 'https://claude.ewayai.fun/')
  const url = new URL(
    buildCockpitToolsURL('test-only', 'Claude account', ' Claude ', [
      'claude-opus-test',
      'claude-sonnet-test',
      'claude-haiku-test',
    ])
  )
  expect(url.searchParams.get('provider')).toBe('claude')
  expect(url.searchParams.get('api_base_url')).toBe('https://claude.ewayai.fun')
  expect(url.searchParams.get('activate')).toBe('false')
  const account = JSON.parse(url.searchParams.get('token') || '')
  expect(account).toEqual({
    auth_mode: 'api_key',
    api_key: 'sk-test-only',
    name: 'Claude account',
    api_base_url: 'https://claude.ewayai.fun',
    api_provider_name: 'Eway Claude',
    api_key_field: 'ANTHROPIC_AUTH_TOKEN',
    api_model_catalog: [
      'claude-opus-test',
      'claude-sonnet-test',
      'claude-haiku-test',
    ],
    api_extra_env: {
      ANTHROPIC_MODEL: 'claude-sonnet-test',
      ANTHROPIC_DEFAULT_SONNET_MODEL: 'claude-sonnet-test',
      ANTHROPIC_DEFAULT_OPUS_MODEL: 'claude-opus-test',
      ANTHROPIC_DEFAULT_HAIKU_MODEL: 'claude-haiku-test',
    },
  })
})

it('maps missing Claude model families to the available model', () => {
  const url = new URL(
    buildCockpitToolsURL('test-only', 'Claude account', 'Claude', [
      'claude-opus-test',
    ])
  )
  expect(JSON.parse(url.searchParams.get('token') || '').api_extra_env).toEqual(
    {
      ANTHROPIC_MODEL: 'claude-opus-test',
      ANTHROPIC_DEFAULT_SONNET_MODEL: 'claude-opus-test',
      ANTHROPIC_DEFAULT_OPUS_MODEL: 'claude-opus-test',
      ANTHROPIC_DEFAULT_HAIKU_MODEL: 'claude-opus-test',
    }
  )
})

it('saves the Codex API-key configuration without activating it', () => {
  localStorage.setItem(
    'status',
    JSON.stringify({ server_address: 'https://new-api.example.com/' })
  )

  const url = new URL(
    buildCockpitToolsURL('token-value', '我的 API & "开发" / 🚀')
  )

  expect(url.protocol).toBe('cockpit-tools:')
  expect(url.hostname).toBe('import')
  expect(url.searchParams.get('provider')).toBe('codex')
  expect(url.searchParams.get('api_base_url')).toBe(
    'https://new-api.example.com/v1'
  )
  expect(url.searchParams.get('auto_import')).toBe('true')
  expect(url.searchParams.get('activate')).toBe('false')
  expect(JSON.parse(url.searchParams.get('token') || '')).toEqual({
    auth_mode: 'apikey',
    OPENAI_API_KEY: 'sk-token-value',
    account_name: '我的 API & "开发" / 🚀',
  })
})

it('does not duplicate an existing sk- prefix', () => {
  const url = new URL(buildCockpitToolsURL('sk-already-prefixed', 'DeepSeek'))

  expect(JSON.parse(url.searchParams.get('token') || '')).toMatchObject({
    OPENAI_API_KEY: 'sk-already-prefixed',
    account_name: 'DeepSeek',
  })
})

it('includes a complete account batch so Cockpit preserves the model catalog', () => {
  const url = new URL(
    buildCockpitToolsURL('test-only', 'OpenAI token', 'OpenAI', ['gpt-5.6-sol'])
  )
  const [batch] = JSON.parse(url.searchParams.get('token') || '').items
  expect(batch).toHaveLength(1)
  expect(batch[0]).toMatchObject({
    auth_mode: 'apikey',
    openai_api_key: 'sk-test-only',
    api_base_url: expect.stringMatching(/\/v1$/),
    api_provider_id: 'cockpit_api',
    api_model_catalog: ['gpt-5.6-sol'],
    api_model_vision_support: { 'gpt-5.6-sol': true },
    api_sync_model_catalog_to_codex: true,
    api_wire_api: 'responses',
    account_name: 'OpenAI token',
    tokens: { id_token: '', access_token: '' },
  })
  expect(batch[0]).not.toHaveProperty('OPENAI_API_KEY')
  expect(batch[0]).not.toHaveProperty('api_supports_vision')
  expect(url.searchParams.get('activate')).toBe('false')
})

it('declares vision only for verified models in the imported catalog', () => {
  const url = new URL(
    buildCockpitToolsURL('test-only', 'Mixed models', undefined, [
      'gpt-5.6-sol',
      'gpt-5.6-terra',
      'gpt-6-astra',
      'deepseek-flash',
      'unverified-model',
    ])
  )
  const account = JSON.parse(url.searchParams.get('token') || '').items[0][0]

  expect(account.api_model_vision_support).toEqual({
    'gpt-5.6-sol': true,
    'gpt-5.6-terra': true,
    'gpt-6-astra': true,
    'deepseek-flash': true,
  })
  expect(account.api_model_catalog).toContain('unverified-model')
  expect(account).not.toHaveProperty('api_supports_vision')
})

it('fetches models with the selected token and includes only returned model IDs', async () => {
  const fetchMock = vi.fn().mockResolvedValue(
    new Response(
      JSON.stringify({
        data: [
          { id: 'deepseek-flash' },
          { id: 'deepseek-flash' },
          { id: ' ' },
          { id: 5 },
          {},
        ],
      })
    )
  )
  vi.stubGlobal('fetch', fetchMock)
  const url = new URL(
    await fetchCockpitToolsURL('test-only', 'DeepSeek', 'DeepSeek')
  )
  expect(fetchMock).toHaveBeenCalledWith(
    '/v1/models',
    expect.objectContaining({
      headers: { Authorization: 'Bearer sk-test-only' },
      credentials: 'omit',
    })
  )
  expect(
    JSON.parse(url.searchParams.get('token') || '').items[0][0]
      .api_model_catalog
  ).toEqual(['deepseek-flash'])
})

it.each([
  new Response('{}', { status: 401 }),
  new Response(JSON.stringify({ data: [] })),
  new Response(JSON.stringify({ data: { id: 'invalid' } })),
])(
  'does not generate an import when the model endpoint fails or has no models',
  async (response) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response))
    await expect(fetchCockpitToolsURL('test-only', 'Token')).rejects.toThrow()
  }
)
