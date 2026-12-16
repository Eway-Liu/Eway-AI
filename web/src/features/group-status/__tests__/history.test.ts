import { describe, expect, it } from 'vitest'

import { fillHourlyStatus } from '@/features/group-status/lib/history'

describe('group status history', () => {
  it('shows the latest 24 hourly buckets and preserves empty hours', () => {
    const history = fillHourlyStatus(
      [
        {
          ts: 1_800_000_000,
          request_count: 100,
          success_count: 100,
          success_rate: 100,
          avg_ttft_ms: 800,
          avg_tps: 42.5,
          cache_rate: 61.25,
        },
        {
          ts: 1_800_003_600,
          request_count: 1,
          success_count: 0,
          success_rate: 0,
          avg_ttft_ms: 0,
          avg_tps: 0,
          cache_rate: null,
        },
      ],
      1_800_003_600
    )

    expect(history).toHaveLength(24)
    expect(history.at(-1)).toMatchObject({
      ts: 1_800_003_600,
      requestCount: 1,
      successRate: 0,
      avgTtftMs: 0,
      avgTps: 0,
      cacheRate: null,
    })
    expect(history.at(-2)).toMatchObject({
      ts: 1_800_000_000,
      requestCount: 100,
      successRate: 100,
      avgTtftMs: 800,
      avgTps: 42.5,
      cacheRate: 61.25,
    })
    expect(history[0].requestCount).toBe(0)
    expect(history[0].successRate).toBeNull()
    expect(history[0].cacheRate).toBeNull()
  })
})
