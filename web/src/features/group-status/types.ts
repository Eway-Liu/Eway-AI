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
    // The group whose upstream accounts this user may look up.
    provenance_group?: string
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

export type ProvenanceQuota = { percent: number; reset_at: string }

export type ProvenanceAccount = {
  id: number
  name: string
  plan: string
  status: string
  email: string
  banned_today: boolean
  created_at: string
  quotas: Partial<
    Record<'five_hour' | 'seven_day' | 'fable', ProvenanceQuota>
  > | null
}

export type ProvenanceResponse = {
  success: boolean
  message?: string
  data: {
    group: string
    accounts_at: string
    // The upstream did not answer, so this is the last list it returned.
    stale: boolean
    summary: { total: number; normal: number; limited: number; banned: number }
    ban_stats: { today_banned: number; today_rate: number }
    accounts: ProvenanceAccount[] | null
  }
}
