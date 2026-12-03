/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import type { TimeGranularity } from '@/lib/time'

// ============================================================================
// Quota & Usage Data Types
// ============================================================================

export interface QuotaDataItem {
  id?: number
  user_id?: number
  username?: string
  model_name?: string
  created_at: number
  cache_read_tokens?: number
  cache_creation_tokens?: number
  token_used?: number
  prompt_tokens?: number
  completion_tokens?: number
  count?: number
  quota?: number
}

// ============================================================================
// Uptime Monitoring Types
// ============================================================================

export interface UptimeMonitor {
  name: string
  uptime: number
  status: number
  group?: string
}

export interface UptimeGroupResult {
  categoryName: string
  monitors: UptimeMonitor[]
}

// ============================================================================
// Dashboard Filter Types
// ============================================================================

export interface DashboardFilters {
  range?: DashboardRangeSelection
  start_timestamp?: Date
  end_timestamp?: Date
  time_granularity?: TimeGranularity
  username?: string
}

export type ConsumptionDistributionChartType = 'bar' | 'area'

export type ModelAnalyticsChartTab = 'trend' | 'top'

export type DashboardPreset =
  | 'last24h'
  | 'today'
  | 'yesterday'
  | 'last7days'
  | 'last14days'
  | 'last29days'
export type DashboardRangeSelection =
  | { mode: 'preset'; preset: DashboardPreset }
  | { mode: 'custom'; start: Date; end: Date }
export interface ResolvedDashboardRange {
  refresh_id?: number
  start_timestamp: number
  end_timestamp: number
  queried_at: number
  timezone: 'Asia/Shanghai'
}
export interface DashboardResult {
  data: QuotaDataItem[]
  range: ResolvedDashboardRange
}

// User analytics selections are held by the dashboard parent so they survive
// switching between dashboard sub-sections, matching the model filters.
export interface UserChartsFilters {
  timeGranularity: TimeGranularity
  range?: DashboardRangeSelection
  topUserLimit: number
}

// ============================================================================
// API Info Types
// ============================================================================

export interface ApiInfoItem {
  url: string
  route: string
  description: string
  color: string
}

export interface PingStatus {
  latency: number | null
  testing: boolean
  error: boolean
}

export type PingStatusMap = Record<string, PingStatus>

// ============================================================================
// Chart Types
// ============================================================================

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type VChartSpec = Record<string, any>

export interface DashboardChartItem {
  label: string
  value: number
  display: string
  share?: number
}

export interface DashboardChartDetail {
  key: string
  title: string
  totalLabel: string
  totalDisplay: string
  total: number
  items: DashboardChartItem[]
  future: boolean
}

export interface ProcessedChartData {
  spec_line: VChartSpec
  spec_area: VChartSpec
  spec_model_line: VChartSpec
  quotaDetails: DashboardChartDetail[]
  callDetails: DashboardChartDetail[]
  modelRanking: DashboardChartItem[]
  totalQuotaDisplay: string
  totalCountDisplay: string
  hasData: boolean
}

export interface ProcessedUserChartData {
  spec_user_trend: VChartSpec
  details: DashboardChartDetail[]
  ranking: DashboardChartItem[]
  totalDisplay: string
  hasData: boolean
}

// ============================================================================
// Announcement Types
// ============================================================================

export interface AnnouncementItem {
  id?: number
  content: string
  publishDate?: string
  type?: 'default' | 'ongoing' | 'success' | 'warning' | 'error'
  extra?: string
}

// ============================================================================
// FAQ Types
// ============================================================================

export interface FAQItem {
  id?: number
  question: string
  answer: string
}
