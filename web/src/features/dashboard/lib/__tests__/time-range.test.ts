import { describe, expect, test } from 'vitest'

import { buildQueryParams } from '../filters'
import {
  getDashboardBuckets,
  getDashboardBucketStart,
  getDashboardRangeMinutes,
  resolveDashboardRange,
  describeDashboardBucket,
} from '../time-range'

const now = new Date('2026-10-16T12:00:00+08:00')

describe('dashboard explicit time ranges', () => {
  test.each([
    ['last24h', '2026-10-15T12:00:00+08:00', '2026-10-16T12:00:00+08:00'],
    ['today', '2026-10-16T00:00:00+08:00', '2026-10-17T00:00:00+08:00'],
    ['yesterday', '2026-10-15T00:00:00+08:00', '2026-10-16T00:00:00+08:00'],
    ['last7days', '2026-10-10T00:00:00+08:00', '2026-10-17T00:00:00+08:00'],
    ['last14days', '2026-10-03T00:00:00+08:00', '2026-10-17T00:00:00+08:00'],
    ['last29days', '2026-09-18T00:00:00+08:00', '2026-10-17T00:00:00+08:00'],
  ] as const)(
    '%s resolves precise Beijing boundaries',
    (preset, start, end) => {
      expect(resolveDashboardRange({ mode: 'preset', preset }, now)).toEqual({
        start_timestamp: Date.parse(start) / 1000,
        end_timestamp: Date.parse(end) / 1000,
        queried_at: now.getTime() / 1000,
        timezone: 'Asia/Shanghai',
      })
    }
  )

  test('today moves to the new date at Beijing midnight across New Year', () => {
    const range = resolveDashboardRange(
      { mode: 'preset', preset: 'today' },
      new Date('2026-12-31T16:00:00Z')
    )
    expect(range.start_timestamp).toBe(
      Date.parse('2027-01-01T00:00:00+08:00') / 1000
    )
    expect(range.end_timestamp).toBe(
      Date.parse('2027-01-02T00:00:00+08:00') / 1000
    )
  })

  test('custom times preserve seconds and reject equal, reversed or invalid bounds', () => {
    const start = new Date('2026-10-15T12:34:56+08:00')
    const end = new Date('2026-10-16T00:00:00+08:00')
    expect(
      resolveDashboardRange({ mode: 'custom', start, end }, now).start_timestamp
    ).toBe(start.getTime() / 1000)
    for (const [a, b] of [
      [end, start],
      [start, start],
      [new Date('invalid'), end],
    ]) {
      expect(() =>
        resolveDashboardRange({ mode: 'custom', start: a, end: b }, now)
      ).toThrow()
    }
  })

  test('a day or week bucket uses Beijing midnight and Monday regardless of host timezone', () => {
    const timestamp = Date.parse('2026-10-15T23:30:00Z') / 1000
    expect(getDashboardBucketStart(timestamp, 'day')).toBe(
      Date.parse('2026-10-16T00:00:00+08:00') / 1000
    )
    expect(getDashboardBucketStart(timestamp, 'week')).toBe(
      Date.parse('2026-10-12T00:00:00+08:00') / 1000
    )
  })

  test('today averages exclude future hours and future-only custom ranges have no elapsed minutes', () => {
    expect(
      getDashboardRangeMinutes(
        resolveDashboardRange({ mode: 'preset', preset: 'today' }, now)
      )
    ).toBe(720)
    expect(
      getDashboardRangeMinutes(
        resolveDashboardRange({ mode: 'preset', preset: 'yesterday' }, now)
      )
    ).toBe(1440)
    expect(
      getDashboardRangeMinutes(
        resolveDashboardRange(
          {
            mode: 'custom',
            start: new Date('2026-10-17T00:00:00+08:00'),
            end: new Date('2026-10-18T00:00:00+08:00'),
          },
          now
        )
      )
    ).toBe(0)
  })

  test('rolling boundary days and today receive different visible coverage labels', () => {
    const partial = describeDashboardBucket(
      Date.parse('2026-10-15T00:00:00+08:00') / 1000,
      'day',
      resolveDashboardRange({ mode: 'preset', preset: 'last24h' }, now)
    )
    expect(partial).toMatchObject({
      period: '2026-10-15 12:00:00 → 2026-10-16 00:00:00',
      statusKey: 'Partial period',
      totalKey: 'Period total',
    })
    const today = describeDashboardBucket(
      Date.parse('2026-10-16T00:00:00+08:00') / 1000,
      'day',
      resolveDashboardRange({ mode: 'preset', preset: 'today' }, now)
    )
    expect(today.statusKey).toBe('As of query time')
    expect(today.totalKey).toBe('Total as of query time')
    expect(
      describeDashboardBucket(
        Date.parse('2026-10-15T00:00:00+08:00') / 1000,
        'day',
        resolveDashboardRange({ mode: 'preset', preset: 'yesterday' }, now)
      ).statusKey
    ).toBe('Full period')
  })
})

test('rejects unbounded chart expansion instead of truncating totals', () => {
  const range = resolveDashboardRange(
    {
      mode: 'custom',
      start: new Date('1900-01-01'),
      end: new Date('2100-01-01'),
    },
    now
  )
  expect(() => getDashboardBuckets(range, 'hour')).toThrow(
    'Time range contains too many chart points'
  )
})

test('API cutoff matches the snapshot even when today ends in the future', () => {
  const range = resolveDashboardRange({ mode: 'preset', preset: 'today' }, now)
  expect(buildQueryParams(range).end_timestamp).toBe(range.queried_at)
})
