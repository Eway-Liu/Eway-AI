import type { GroupStatusBucket, HourlyGroupStatus } from '../types'

// The server already folds each group's samples into whole hours.
export function fillHourlyStatus(
  buckets: GroupStatusBucket[],
  windowEnd: number
): HourlyGroupStatus[] {
  const byHour = new Map<number, GroupStatusBucket>()
  for (const bucket of buckets) {
    byHour.set(Math.floor(bucket.ts / 3600) * 3600, bucket)
  }

  const lastHour = Math.floor(windowEnd / 3600) * 3600
  return Array.from({ length: 24 }, (_, index) => {
    const ts = lastHour - (23 - index) * 3600
    const value = byHour.get(ts)
    const requestCount = value?.request_count ?? 0
    const successCount = value?.success_count ?? 0
    return {
      ts,
      requestCount,
      successCount,
      successRate:
        requestCount > 0
          ? Math.round((successCount / requestCount) * 10000) / 100
          : null,
      avgTtftMs: value?.avg_ttft_ms ?? 0,
      avgTps: value?.avg_tps ?? 0,
      cacheRate: value?.cache_rate ?? null,
    }
  })
}
