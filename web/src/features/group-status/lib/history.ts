import type { GroupStatusBucket, HourlyGroupStatus } from '../types'

export function fillHourlyStatus(
  buckets: GroupStatusBucket[],
  windowEnd: number
): HourlyGroupStatus[] {
  const byHour = new Map<
    number,
    { requestCount: number; successCount: number }
  >()
  for (const bucket of buckets) {
    const hour = Math.floor(bucket.ts / 3600) * 3600
    const value = byHour.get(hour) ?? { requestCount: 0, successCount: 0 }
    value.requestCount += bucket.request_count
    value.successCount += bucket.success_count
    byHour.set(hour, value)
  }

  const lastHour = Math.floor(windowEnd / 3600) * 3600
  return Array.from({ length: 24 }, (_, index) => {
    const ts = lastHour - (23 - index) * 3600
    const value = byHour.get(ts)
    return {
      ts,
      requestCount: value?.requestCount ?? 0,
      successCount: value?.successCount ?? 0,
      successRate:
        value && value.requestCount > 0
          ? Math.round((value.successCount / value.requestCount) * 10000) / 100
          : null,
    }
  })
}
