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
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import {
  encodeChannelConnectionInfo,
  parseChannelConnectionInfo,
} from '@/lib/channel-connection-info'

import { buildCCSwitchURL, getTokenServerAddress } from '../api-key-links'
import { buildCockpitToolsURL } from '../cockpit-tools'

beforeEach(() => {
  localStorage.clear()
  vi.stubEnv('VITE_OPENAI_BASE_URL', 'https://openai.ewayai.fun')
  vi.stubEnv('VITE_DEEPSEEK_BASE_URL', 'https://deepseek.ewayai.fun')
  vi.stubEnv('VITE_CLAUDE_BASE_URL', 'https://claude.ewayai.fun')
  localStorage.setItem(
    'status',
    JSON.stringify({ server_address: 'https://ewayai.fun/' })
  )
})
afterEach(() => {
  localStorage.clear()
  vi.unstubAllEnvs()
})

it.each([
  [['gpt-6-sol', 'gpt-6-astra'], 'https://openai.ewayai.fun'],
  [['claude-opus-5-5', 'claude-sonnet-5-5'], 'https://claude.ewayai.fun'],
  [['deepseek-flash'], 'https://deepseek.ewayai.fun'],
])(
  'copies connection info using the available models %s',
  (models, address) => {
    expect(
      parseChannelConnectionInfo(
        encodeChannelConnectionInfo(
          'sk-test-only',
          getTokenServerAddress(models)
        )
      )
    ).toEqual({ key: 'sk-test-only', url: address })
  }
)

it.each(['CC', 'CC-Kiro', 'a future renamed group', 'GPT'])(
  'uses Claude models independently of group %s',
  (group) => {
    const url = new URL(
      buildCockpitToolsURL('test-only', group, ['claude-sonnet-test'])
    )
    expect(url.searchParams.get('provider')).toBe('claude')
    expect(JSON.parse(url.searchParams.get('token') || '')).toMatchObject({
      api_base_url: 'https://claude.ewayai.fun',
      auth_mode: 'api_key',
      name: group,
    })
  }
)

it.each([[['gpt-6-sol', 'claude-sonnet-test']], [['unknown-model']], [[]]])(
  'keeps the site address for mixed, unknown, or empty models %s',
  (models) => {
    expect(getTokenServerAddress(models)).toBe('https://ewayai.fun')
  }
)

it('uses the site address when a model endpoint is not configured', () => {
  vi.stubEnv('VITE_OPENAI_BASE_URL', '')
  expect(getTokenServerAddress(['gpt-test'])).toBe('https://ewayai.fun')
})
it('removes trailing slashes before adding the protocol path', () => {
  vi.stubEnv('VITE_OPENAI_BASE_URL', 'https://openai.ewayai.fun///')
  expect(
    new URL(
      buildCockpitToolsURL('test-only', 'Test', ['gpt-test'])
    ).searchParams.get('api_base_url')
  ).toBe('https://openai.ewayai.fun/v1')
})
it('falls back to the page origin when stored status is invalid', () => {
  localStorage.setItem('status', '{invalid')
  expect(getTokenServerAddress([])).toBe(window.location.origin)
})
it.each([
  ['codex', 'gpt-test', 'https://openai.ewayai.fun/v1'],
  ['claude', 'claude-test', 'https://claude.ewayai.fun'],
  ['codex', 'deepseek-flash', 'https://deepseek.ewayai.fun/v1'],
])('uses the selected CC Switch model for %s', (app, model, endpoint) => {
  const url = new URL(
    buildCCSwitchURL(app, 'Test & account', { model }, 'sk-test-only')
  )
  expect(url.searchParams.get('endpoint')).toBe(endpoint)
  expect(url.searchParams.get('apiKey')).toBe('sk-test-only')
})
