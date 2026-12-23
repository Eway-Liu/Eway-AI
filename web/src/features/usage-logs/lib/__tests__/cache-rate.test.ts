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
import { describe, expect, test } from 'vitest'

import { usageLogSchema } from '../../data/schema'
import type { LogOtherData } from '../../types'
import { getCacheRateColor, getLogCacheRate } from '../format'

function cacheRate(promptTokens: number, other: LogOtherData): number | null {
  return getLogCacheRate(
    usageLogSchema.parse({
      id: 1,
      user_id: 1,
      created_at: 1,
      type: 2,
      content: '',
      prompt_tokens: promptTokens,
      other: JSON.stringify(other),
    })
  )
}

describe('usage log cache hit rate', () => {
  test('OpenAI input already includes cached tokens', () => {
    expect(
      cacheRate(1000, { cache_tokens: 750, cache_creation_tokens: 100 })
    ).toBe(75)
  })

  test('Claude input adds cache reads and writes to the prompt tokens', () => {
    expect(
      cacheRate(100, {
        claude: true,
        usage_semantic: 'anthropic',
        cache_tokens: 800,
        cache_creation_tokens: 100,
        cache_creation_tokens_5m: 60,
        cache_creation_tokens_1h: 40,
      })
    ).toBe(80)
  })

  test('untagged Claude usage is recognized by its 5m and 1h cache writes', () => {
    expect(
      cacheRate(100, { cache_tokens: 800, cache_creation_tokens_5m: 100 })
    ).toBe(80)
  })

  test('a split cache write with a known input total keeps the prompt tokens as the total', () => {
    expect(
      cacheRate(1000, {
        cache_tokens: 800,
        cache_creation_tokens_5m: 100,
        input_tokens_total: 1000,
      })
    ).toBe(80)
  })

  test('a request that missed the cache is 0, not unknown', () => {
    expect(cacheRate(1000, { cache_tokens: 0 })).toBe(0)
  })

  test('more cached tokens than input is capped at 100', () => {
    expect(cacheRate(100, { cache_tokens: 150 })).toBe(100)
  })

  test.each<[string, number, LogOtherData]>([
    ['no input', 0, { cache_tokens: 0 }],
    ['no cache record', 1000, {}],
    ['audio usage', 1000, { cache_tokens: 0, audio: true }],
    ['realtime usage', 1000, { cache_tokens: 0, ws: true }],
  ])('%s has no cache hit rate', (_name, promptTokens, other) => {
    expect(cacheRate(promptTokens, other)).toBeNull()
  })

  test.each([
    [100, 'success'],
    [90, 'success'],
    [89.99, 'warning'],
    [70, 'warning'],
    [69.99, null],
    [0, null],
  ])('a rate of %s has the color %s', (rate, color) => {
    expect(getCacheRateColor(rate)).toBe(color)
  })
})
