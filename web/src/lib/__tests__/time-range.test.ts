import { afterEach, describe, expect, it, vi } from 'vitest'

import { computeTimeRange } from '@/lib/time'

afterEach(() => vi.useRealTimers())

describe('dashboard rolling time range', () => {
  it('ends the default last 24 hours at now without a future buffer', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-10-15T10:54:59Z'))

    const range = computeTimeRange(1)

    expect(range).toEqual({
      start_timestamp: Date.parse('2026-10-14T10:54:59Z') / 1000,
      end_timestamp: Date.parse('2026-10-15T10:54:59Z') / 1000,
    })
  })

  it('preserves explicitly selected second boundaries', () => {
    const range = computeTimeRange(
      1,
      new Date('2026-10-14T10:54:59Z'),
      new Date('2026-10-15T10:54:59Z')
    )

    expect(range.end_timestamp - range.start_timestamp).toBe(86400)
    expect(range.start_timestamp % 3600).toBe(3299)
    expect(range.end_timestamp % 3600).toBe(3299)
  })

  it('uses next midnight as the exclusive end of a selected calendar day', () => {
    const day = new Date(2026, 9, 14, 12)
    const range = computeTimeRange(1, day, day, true)

    expect(range.start_timestamp).toBe(new Date(2026, 9, 14).getTime() / 1000)
    expect(range.end_timestamp).toBe(new Date(2026, 9, 15).getTime() / 1000)
  })
})
