import dayjs from 'dayjs'
import timezone from 'dayjs/plugin/timezone'
import utc from 'dayjs/plugin/utc'

import type { TimeGranularity } from '@/lib/time'

import type {
  DashboardFilters,
  DashboardRangeSelection,
  ResolvedDashboardRange,
} from '../types'

dayjs.extend(utc)
dayjs.extend(timezone)

export const DASHBOARD_TIMEZONE = 'Asia/Shanghai' as const

export function resolveDashboardRange(
  selection: DashboardRangeSelection,
  now = new Date()
): ResolvedDashboardRange {
  const current = dayjs(now).tz(DASHBOARD_TIMEZONE)
  let start = current
  let end = current
  if (selection.mode === 'custom') {
    start = dayjs(selection.start)
    end = dayjs(selection.end)
  } else if (selection.preset === 'last24h') {
    start = current.subtract(24, 'hour')
  } else {
    const today = current.startOf('day')
    end = today.add(1, 'day')
    start = today
    if (selection.preset === 'yesterday') {
      start = today.subtract(1, 'day')
      end = today
    } else {
      const days = { today: 1, last7days: 7, last14days: 14, last29days: 29 }[
        selection.preset
      ]
      start = today.subtract(days - 1, 'day')
    }
  }
  if (!start.isValid() || !end.isValid() || end.unix() <= start.unix()) {
    throw new Error('End time must be after start time')
  }
  return {
    start_timestamp: start.unix(),
    end_timestamp: end.unix(),
    queried_at: current.unix(),
    timezone: DASHBOARD_TIMEZONE,
  }
}

export function resolveDashboardFiltersRange(
  filters?: DashboardFilters,
  now?: Date
): ResolvedDashboardRange {
  if (filters?.range) return resolveDashboardRange(filters.range, now)
  if (filters?.start_timestamp && filters.end_timestamp) {
    return resolveDashboardRange(
      {
        mode: 'custom',
        start: filters.start_timestamp,
        end: filters.end_timestamp,
      },
      now
    )
  }
  return resolveDashboardRange({ mode: 'preset', preset: 'today' }, now)
}

export function getDashboardRangeMinutes(
  range: ResolvedDashboardRange
): number {
  return (
    Math.max(
      0,
      Math.min(range.end_timestamp, range.queried_at) - range.start_timestamp
    ) / 60
  )
}

export function getDashboardBucketStart(
  timestamp: number,
  granularity: TimeGranularity
): number {
  const date = dayjs.unix(timestamp).tz(DASHBOARD_TIMEZONE)
  if (granularity === 'hour') return date.startOf('hour').unix()
  const day = date.startOf('day')
  if (granularity === 'week') {
    return day.subtract((day.day() + 6) % 7, 'day').unix()
  }
  return day.unix()
}

export function getDashboardBucketEnd(
  timestamp: number,
  granularity: TimeGranularity
): number {
  const start = dayjs
    .unix(getDashboardBucketStart(timestamp, granularity))
    .tz(DASHBOARD_TIMEZONE)
  if (granularity === 'week') return start.add(7, 'day').unix()
  return start.add(1, granularity).unix()
}

export function formatDashboardTime(
  timestamp: number,
  format = 'YYYY-MM-DD HH:mm:ss'
): string {
  return dayjs.unix(timestamp).tz(DASHBOARD_TIMEZONE).format(format)
}

export function formatDashboardBucket(
  timestamp: number,
  granularity: TimeGranularity
): string {
  const start = getDashboardBucketStart(timestamp, granularity)
  if (granularity === 'hour') {
    return formatDashboardTime(start, 'YYYY-MM-DD HH:mm')
  }
  if (granularity === 'week') {
    return `${formatDashboardTime(start, 'YYYY-MM-DD')} – ${formatDashboardTime(getDashboardBucketEnd(start, granularity) - 1, 'YYYY-MM-DD')}`
  }
  return formatDashboardTime(start, 'YYYY-MM-DD')
}

export function getDashboardBuckets(
  range: ResolvedDashboardRange,
  granularity: TimeGranularity
): number[] {
  const buckets: number[] = []
  for (
    let bucket = getDashboardBucketStart(range.start_timestamp, granularity);
    bucket < range.end_timestamp;
    bucket = getDashboardBucketEnd(bucket, granularity)
  ) {
    if (buckets.length >= 1000) {
      throw new Error('Time range contains too many chart points')
    }
    buckets.push(bucket)
  }
  return buckets
}

export function describeDashboardBucket(
  timestamp: number,
  granularity: TimeGranularity,
  range: ResolvedDashboardRange
) {
  const bucketStart = getDashboardBucketStart(timestamp, granularity)
  const bucketEnd = getDashboardBucketEnd(timestamp, granularity)
  const start = Math.max(bucketStart, range.start_timestamp)
  const requestedEnd = Math.min(bucketEnd, range.end_timestamp)
  const end = Math.max(start, Math.min(requestedEnd, range.queried_at))
  let statusKey = 'Full period'
  let totalKey = 'Total:'
  if (requestedEnd > range.queried_at) {
    statusKey = 'As of query time'
    totalKey = 'Total as of query time'
  } else if (start > bucketStart || requestedEnd < bucketEnd) {
    statusKey = 'Partial period'
    totalKey = 'Period total'
  }
  return {
    period: `${formatDashboardTime(start)} → ${formatDashboardTime(end)}`,
    statusKey,
    totalKey,
  }
}
