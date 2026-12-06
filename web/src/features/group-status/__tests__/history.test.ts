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
          avg_latency_ms: 800,
        },
        {
          ts: 1_800_003_600,
          request_count: 1,
          success_count: 0,
          success_rate: 0,
          avg_latency_ms: 0,
        },
      ],
      1_800_003_600
    )

    expect(history).toHaveLength(24)
    expect(history.at(-1)).toMatchObject({
      ts: 1_800_003_600,
      requestCount: 1,
      successRate: 0,
      avgLatencyMs: null,
    })
    expect(history.at(-2)).toMatchObject({
      ts: 1_800_000_000,
      requestCount: 100,
      successRate: 100,
      avgLatencyMs: 800,
    })
    expect(history[0].requestCount).toBe(0)
    expect(history[0].successRate).toBeNull()
    expect(history[0].avgLatencyMs).toBeNull()
  })

  it('weights latency by request count when buckets share an hour', () => {
    const history = fillHourlyStatus(
      [
        {
          ts: 1_800_000_000,
          request_count: 3,
          success_count: 3,
          success_rate: 100,
          avg_latency_ms: 1000,
        },
        {
          ts: 1_800_000_900,
          request_count: 1,
          success_count: 1,
          success_rate: 100,
          avg_latency_ms: 3000,
        },
      ],
      1_800_000_000
    )

    expect(history.at(-1)).toMatchObject({
      requestCount: 4,
      avgLatencyMs: 1500,
    })
  })
})
