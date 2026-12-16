export type GroupStatusBucket = {
  ts: number
  request_count: number
  success_count: number
  success_rate: number
  avg_ttft_ms: number
  avg_tps: number
  // Share of input tokens read from the cache; null without token samples.
  cache_rate: number | null
}

export type GroupStatusGroup = {
  group: string
  request_count: number
  success_count: number
  success_rate: number | null
  avg_ttft_ms: number
  avg_tps: number
  cache_rate: number | null
  series: GroupStatusBucket[]
}

export type GroupStatusResponse = {
  success: boolean
  message?: string
  data: {
    window_start: number
    window_end: number
    groups: GroupStatusGroup[]
  }
}

export type HourlyGroupStatus = {
  ts: number
  requestCount: number
  successCount: number
  successRate: number | null
  avgTtftMs: number
  avgTps: number
  cacheRate: number | null
}
