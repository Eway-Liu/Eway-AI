import type { GroupStatusBucket } from '@/features/group-status/types'
import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'

export type ChannelPerformanceItem = {
  channel_id: number
  channel_name: string
  priority: number
  model: string
  request_count: number
  success_count: number
  success_rate: number
  avg_ttft_ms: number
  avg_tps: number
  cache_rate: number | null
  state: 'normal' | 'open' | 'insufficient'
  // Estimated seconds per request, raised by failures and cache misses; null
  // without recent requests.
  cost_seconds: number | null
  in_flight: number
  series: GroupStatusBucket[]
}

export type ChannelPerformance = {
  window_end: number
  routing_mode: 'off' | 'observe' | 'on'
  items: ChannelPerformanceItem[]
}

export async function getChannelPerformance(): Promise<ChannelPerformance> {
  const response = await api.get<{
    success: boolean
    message?: string
    data: ChannelPerformance
  }>('/api/channel/performance', { params: { hours: 24 } })
  return requireServerSuccess(response.data).data
}
