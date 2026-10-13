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
  ['OpenAI', 'https://openai.ewayai.fun'],
  ['DeepSeek', 'https://deepseek.ewayai.fun'],
  [' Claude ', 'https://claude.ewayai.fun'],
  [' openai ', 'https://openai.ewayai.fun'],
])(
  'exports %s connection info with its group endpoint and unchanged key',
  (group, address) => {
    const info = encodeChannelConnectionInfo(
      'sk-test-only',
      getTokenServerAddress(group)
    )
    expect(parseChannelConnectionInfo(info)).toEqual({
      key: 'sk-test-only',
      url: address,
    })
  }
)

it.each([
  ['OpenAI', 'https://openai.ewayai.fun/v1'],
  ['DeepSeek', 'https://deepseek.ewayai.fun/v1'],
])(
  'imports %s into Cockpit using the group endpoint regardless of token name',
  (group, address) => {
    const url = new URL(
      buildCockpitToolsURL('sk-test-only', 'Unrelated token name', group)
    )
    expect(url.searchParams.get('api_base_url')).toBe(address)
    expect(url.searchParams.get('activate')).toBe('false')
    expect(JSON.parse(url.searchParams.get('token') || '')).toEqual({
      auth_mode: 'apikey',
      OPENAI_API_KEY: 'sk-test-only',
      account_name: 'Unrelated token name',
    })
  }
)

it.each([
  ['OpenAI', 'codex', 'https://openai.ewayai.fun/v1'],
  ['DeepSeek', 'codex', 'https://deepseek.ewayai.fun/v1'],
  ['DeepSeek', 'claude', 'https://deepseek.ewayai.fun'],
  ['OpenAI', 'gemini', 'https://openai.ewayai.fun'],
])(
  'imports %s into CC Switch %s with the correct endpoint',
  (group, app, endpoint) => {
    const url = new URL(
      buildCCSwitchURL(
        app,
        'Test & account',
        { model: 'test-model' },
        'sk-test-only',
        group
      )
    )
    expect(url.protocol).toBe('ccswitch:')
    expect(url.searchParams.get('endpoint')).toBe(endpoint)
    expect(url.searchParams.get('apiKey')).toBe('sk-test-only')
    expect(url.searchParams.get('name')).toBe('Test & account')
    expect(url.searchParams.get('model')).toBe('test-model')
    expect(url.searchParams.get('homepage')).toBe(getTokenServerAddress(group))
  }
)

it.each(['auto', 'default', 'openai-other', '', null, undefined])(
  'preserves the site address for unmapped group %s',
  (group) => {
    expect(getTokenServerAddress(group)).toBe('https://ewayai.fun')
  }
)

it('uses the site address when a group endpoint is not configured', () => {
  vi.stubEnv('VITE_OPENAI_BASE_URL', '')
  expect(getTokenServerAddress('OpenAI')).toBe('https://ewayai.fun')
})

it('removes trailing slashes before adding the protocol path', () => {
  vi.stubEnv('VITE_OPENAI_BASE_URL', 'https://openai.ewayai.fun///')
  const url = new URL(buildCockpitToolsURL('test-only', 'Test', 'OpenAI'))
  expect(url.searchParams.get('api_base_url')).toBe(
    'https://openai.ewayai.fun/v1'
  )
})

it('falls back to the page origin when stored status is invalid', () => {
  localStorage.setItem('status', '{invalid')
  expect(getTokenServerAddress('auto')).toBe(window.location.origin)
  expect(getTokenServerAddress('DeepSeek')).toBe('https://deepseek.ewayai.fun')
})
