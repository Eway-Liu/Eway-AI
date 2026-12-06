export type GroupStatusBucket = {
  ts: number
  request_count: number
  success_count: number
  success_rate: number
  avg_latency_ms: number
}

export type GroupStatusGroup = {
  group: string
  request_count: number
  success_count: number
  success_rate: number | null
  avg_latency_ms: number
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
  avgLatencyMs: number | null
}
