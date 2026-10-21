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
import { useQuery } from '@tanstack/react-query'
import { Users, Loader2 } from 'lucide-react'
import { useMemo, useCallback } from 'react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@/components/empty-state'
import { Button } from '@/components/ui/button'
import { IconBadge } from '@/components/ui/icon-badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { getUserQuotaDataByUsers } from '@/features/dashboard/api'
import { processUserChartData } from '@/features/dashboard/lib'
import type {
  UserChartsFilters,
  ResolvedDashboardRange,
} from '@/features/dashboard/types'
import { requireServerSuccess } from '@/lib/server-error-message'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { buildQueryParams } from '../../lib/filters'
import { resolveDashboardRange } from '../../lib/time-range'
import { ChartRanking } from '../ui/chart-ranking'
import { DashboardTimeChart } from '../ui/dashboard-time-chart'

const TOP_USER_LIMIT_OPTIONS = [5, 10, 20, 50]

interface UserChartsProps {
  onRefresh?: () => void
  range?: ResolvedDashboardRange
  filters: UserChartsFilters
  onFiltersChange: (filters: UserChartsFilters) => void
}

export function UserCharts(props: UserChartsProps) {
  const { t } = useTranslation()
  const currency = useSystemConfigStore((state) => state.config.currency)

  // The selection is owned by the dashboard parent so it persists across
  // sub-section switches; the rolling window is derived from the chosen range.
  const timeGranularity = props.filters.timeGranularity
  const topUserLimit = props.filters.topUserLimit
  const onFiltersChange = props.onFiltersChange

  const handleTopUserLimitChange = useCallback(
    (limit: number) => {
      onFiltersChange({ ...props.filters, topUserLimit: limit })
    },
    [onFiltersChange, props.filters]
  )

  const timeRange = useMemo(
    () =>
      props.range ??
      resolveDashboardRange(
        props.filters.range ?? { mode: 'preset', preset: 'today' }
      ),
    [props.range, props.filters.range]
  )
  const {
    data: userResult,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['dashboard', 'user-quota', timeRange],
    queryFn: async () => ({
      data:
        timeRange.queried_at <= timeRange.start_timestamp
          ? []
          : requireServerSuccess(
              await getUserQuotaDataByUsers(buildQueryParams(timeRange))
            ).data,
      range: timeRange,
    }),
    retry: false,
    staleTime: 60_000,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const chartData = useMemo(
    () =>
      processUserChartData(
        isLoading ? [] : (userResult?.data ?? []),
        timeGranularity,
        t,
        topUserLimit,
        userResult?.range,
        currency
      ),
    [userResult, isLoading, timeGranularity, t, topUserLimit, currency]
  )

  let trendContent = null
  if (isLoading) trendContent = <Skeleton className='m-4 h-[300px]' />
  else if (!isError) {
    trendContent = chartData.hasData ? (
      <DashboardTimeChart
        spec={chartData.spec_user_trend}
        details={chartData.details}
        label={t('Selected users cost trend')}
      />
    ) : (
      <EmptyState />
    )
  }
  return (
    <div className='space-y-3'>
      <div className='flex items-center gap-1.5 overflow-x-auto pb-1 sm:gap-2'>
        <Tabs
          value={String(topUserLimit)}
          onValueChange={(value) => handleTopUserLimitChange(Number(value))}
          className='shrink-0'
        >
          <TabsList>
            <span className='text-muted-foreground px-2 text-xs font-medium whitespace-nowrap'>
              {t('Top Users')}
            </span>
            {TOP_USER_LIMIT_OPTIONS.map((limit) => (
              <TabsTrigger
                key={limit}
                value={String(limit)}
                className='px-2.5 text-xs'
              >
                {t('Top {{count}}', { count: limit })}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        {isLoading && (
          <Loader2 className='text-muted-foreground size-4 animate-spin' />
        )}
      </div>

      {isError && (
        <p role='alert' className='text-destructive text-xs'>
          {t('Statistics unavailable')}{' '}
          <Button
            variant='outline'
            size='sm'
            onClick={() =>
              props.onRefresh ? props.onRefresh() : void refetch()
            }
          >
            {t('Retry')}
          </Button>
        </p>
      )}
      <div className='grid gap-4'>
        <section
          className='bg-card overflow-hidden rounded-xl border'
          aria-label={t('User Consumption Ranking')}
        >
          <div className='flex items-center gap-2 border-b px-4 py-3 sm:px-5'>
            <IconBadge tone='info' size='sm'>
              <Users />
            </IconBadge>
            <h3 className='text-sm font-semibold'>
              {t('User Consumption Ranking')}
            </h3>
          </div>
          {isLoading ? (
            <Skeleton className='m-4 h-[300px]' />
          ) : (
            !isError && (
              <ChartRanking
                items={chartData.ranking}
                label={t('User Consumption Ranking')}
              />
            )
          )}
        </section>
        <section
          className='bg-card overflow-hidden rounded-xl border'
          aria-label={t('Selected users cost trend')}
        >
          <div className='border-b px-4 py-3 sm:px-5'>
            <h3 className='text-sm font-semibold'>
              {t('Selected users cost trend')}
            </h3>
            <p className='text-muted-foreground mt-1 text-xs'>
              {t('Top users combined total')} · {t('Total:')}{' '}
              <span className='text-foreground tabular-nums'>
                {chartData.totalDisplay}
              </span>
            </p>
          </div>
          {trendContent}
        </section>
      </div>
    </div>
  )
}
