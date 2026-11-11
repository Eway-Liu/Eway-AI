export type GroupStatusBucket = {
  ts: number
  request_count: number
  success_count: number
  success_rate: number
}

export type GroupStatusGroup = {
  group: string
  request_count: number
  success_count: number
  success_rate: number | null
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
}
