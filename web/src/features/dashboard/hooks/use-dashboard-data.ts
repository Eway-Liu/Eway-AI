import { useQuery } from '@tanstack/react-query'

import { requireServerSuccess } from '@/lib/server-error-message'

import { getUserQuotaDates } from '../api'
import { buildQueryParams } from '../lib/filters'
import type {
  DashboardFilters,
  DashboardResult,
  ResolvedDashboardRange,
} from '../types'

export function useDashboardStatistics(
  filters: DashboardFilters,
  range: ResolvedDashboardRange,
  isAdmin: boolean,
  enabled = true
) {
  const params = buildQueryParams(range, filters)
  return useQuery({
    queryKey: [
      'dashboard',
      'models',
      params,
      range.queried_at,
      range.refresh_id,
      isAdmin,
    ],
    queryFn: async (): Promise<DashboardResult> => ({
      data:
        params.end_timestamp <= params.start_timestamp
          ? []
          : requireServerSuccess(await getUserQuotaDates(params, isAdmin)).data,
      range,
    }),
    enabled,
    retry: false,
    staleTime: 60_000,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
}
