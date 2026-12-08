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
import { Link } from '@tanstack/react-router'
import { CreditCard, RefreshCw } from 'lucide-react'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { toIntlLocale } from '@/i18n/languages'
import { formatCompactNumber, formatNumber, formatQuota } from '@/lib/format'
import { ROLE } from '@/lib/roles'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

import { useDashboardChartTheme } from '../../hooks/use-dashboard-chart-theme'
import { useSpendTimeline } from '../../hooks/use-spend-timeline'
import { getRunwayDays, getRunwayHealth, RUNWAY_TONE } from '../../lib/runway'
import { formatSpendBucket, spendAxisLabels } from '../../lib/spend-axis'
import { OTHER_SERIES_KEY } from '../../lib/spend-timeline'
import type { DashboardRangeSelection } from '../../types'
import { SpendChart, type RunwayProjection } from '../ui/spend-chart'
import { SpendRangeControl } from '../ui/spend-range-control'
import { SpendRanking } from '../ui/spend-ranking'

type SpendScope = 'self' | 'site'

/**
 * The console's front page: balance, where it went over the chosen period
 * (stacked by model), how long it lasts at that pace, and the model ranking
 * that drives the chart's highlight.
 */
export function SpendLedger() {
  const { t, i18n } = useTranslation()
  const user = useAuthStore((state) => state.auth.user)
  const theme = useDashboardChartTheme()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const [selection, setSelection] = useState<DashboardRangeSelection>({
    mode: 'preset',
    preset: 'last24h',
  })
  const [scope, setScope] = useState<SpendScope>('self')
  const [activeSeries, setActiveSeries] = useState<string | null>(null)

  const isAdmin = Boolean(user?.role && user.role >= ROLE.ADMIN)
  const siteScope = isAdmin && scope === 'site'
  const remainQuota = Number(user?.quota ?? 0)

  const spendQuery = useSpendTimeline({
    source: siteScope ? 'site' : 'self',
    selection,
    userId: user?.id,
  })
  const spend = spendQuery.data
  const timeline = spend?.timeline

  const colorOf = useCallback(
    (seriesKey: string) => {
      if (seriesKey === OTHER_SERIES_KEY) return theme.other
      const rank = timeline?.series.findIndex((s) => s.key === seriesKey) ?? 0
      return theme.palette[Math.max(rank, 0) % theme.palette.length]
    },
    [theme, timeline]
  )

  let runway: RunwayProjection | null = null
  if (!siteScope && timeline) {
    const days = getRunwayDays(remainQuota, timeline.dailyQuota)
    let label = t('No recent usage')
    if (days !== null && days < 1) label = t('Less than 1 day left')
    else if (days !== null && days > 999) label = `999+ ${t('days')}`
    else if (days !== null) {
      label = `~${formatNumber(Math.floor(days), locale)} ${t('days')}`
    } else if (remainQuota <= 0) label = t('Balance depleted')
    runway = {
      days,
      label,
      health: getRunwayHealth(remainQuota, timeline.dailyQuota),
    }
  }
  const runwayTone = runway ? RUNWAY_TONE[runway.health] : null
  const axis = spend
    ? spendAxisLabels(selection, spend.start, spend.end, t, locale)
    : null

  const totals = timeline?.totals
  const stats = [
    ...(siteScope
      ? []
      : [
          {
            key: 'period',
            label: t('Spent in period'),
            value: totals ? formatQuota(totals.quota) : null,
          },
        ]),
    {
      key: 'requests',
      label: t('Requests'),
      value: totals ? formatNumber(totals.count, locale) : null,
    },
    {
      key: 'input',
      label: t('Input Tokens'),
      value: totals ? formatCompactNumber(totals.promptTokens, locale) : null,
    },
    {
      key: 'output',
      label: t('Output Tokens'),
      value: totals
        ? formatCompactNumber(totals.completionTokens, locale)
        : null,
    },
    {
      key: 'cache',
      label: t('Cache Read'),
      value: totals ? formatCompactNumber(totals.cacheRead, locale) : null,
    },
    {
      key: 'cache-write',
      label: t('Cache Write'),
      value: totals ? formatCompactNumber(totals.cacheWrite, locale) : null,
    },
  ]

  const rankingRows = (timeline?.series ?? []).map((series) => {
    const isOther = series.key === OTHER_SERIES_KEY
    return {
      key: series.key,
      label: isOther
        ? t('Other models ({{models}})', {
            models: series.members?.length ?? 0,
          })
        : series.key,
      seriesKey: series.key,
      quota: series.quota,
      share: series.share,
      count: series.count,
      title: isOther ? series.members?.join('\n') : series.key,
    }
  })

  return (
    <section
      className='bg-card overflow-hidden rounded-2xl border shadow-xs'
      aria-label={siteScope ? t('Site-wide spend') : t('Credit remaining')}
    >
      <div className='flex flex-col gap-6 p-4 sm:p-6'>
        <div className='flex flex-wrap items-start justify-between gap-x-6 gap-y-4'>
          <div className='flex min-w-0 flex-col gap-3'>
            <div className='flex items-center gap-2'>
              <h3 className='text-muted-foreground text-sm font-medium'>
                {siteScope ? t('Site-wide spend') : t('Credit remaining')}
              </h3>
              {runway && runwayTone && (
                <span className='flex items-center gap-1.5 text-xs'>
                  <span
                    className={cn('size-1.5 rounded-full', runwayTone.dot)}
                    aria-hidden='true'
                  />
                  <span className={runwayTone.text}>
                    {t(runwayTone.labelKey)}
                  </span>
                </span>
              )}
            </div>
            <div className='flex flex-wrap items-center gap-x-5 gap-y-3'>
              {siteScope && !totals ? (
                <Skeleton className='h-12 w-44' />
              ) : (
                <div className='text-5xl leading-none font-semibold tracking-tight tabular-nums sm:text-6xl'>
                  {siteScope && totals
                    ? formatQuota(totals.quota)
                    : formatQuota(remainQuota)}
                </div>
              )}
              {!siteScope && (
                <Button
                  variant='outline'
                  size='sm'
                  render={<Link to='/wallet' />}
                >
                  <CreditCard data-icon='inline-start' />
                  {t('Recharge')}
                </Button>
              )}
            </div>
          </div>

          <div className='flex flex-wrap items-center justify-end gap-2'>
            {isAdmin && (
              <Tabs
                value={scope}
                onValueChange={(value) => {
                  setScope(value as SpendScope)
                  setActiveSeries(null)
                }}
              >
                <TabsList aria-label={t('Whose usage')}>
                  <TabsTrigger value='self' className='px-2.5 text-xs'>
                    {t('Mine')}
                  </TabsTrigger>
                  <TabsTrigger value='site' className='px-2.5 text-xs'>
                    {t('All users')}
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            )}
            <SpendRangeControl
              value={selection}
              onChange={(next) => {
                setSelection(next)
                setActiveSeries(null)
              }}
            />
            <Button
              variant='ghost'
              size='icon-sm'
              aria-label={t('Refresh')}
              disabled={spendQuery.isFetching}
              onClick={() => void spendQuery.refetch()}
            >
              <RefreshCw
                className={cn(spendQuery.isFetching && 'animate-spin')}
              />
            </Button>
          </div>
        </div>

        {spendQuery.isPending && <Skeleton className='h-44 w-full sm:h-52' />}
        {spendQuery.isError && !timeline && (
          <div
            role='alert'
            className='text-muted-foreground flex h-44 flex-col items-start justify-center gap-3 rounded-lg border border-dashed px-4 text-sm'
          >
            {t('Statistics unavailable')}
            <Button
              variant='outline'
              size='sm'
              onClick={() => void spendQuery.refetch()}
            >
              {t('Retry')}
            </Button>
          </div>
        )}
        {timeline && axis && (
          <SpendChart
            label={t('Spend by model')}
            timeline={timeline}
            colorOf={colorOf}
            activeSeries={activeSeries}
            runway={runway}
            startLabel={axis.start}
            endLabel={axis.end}
            formatBucket={(bucket) =>
              formatSpendBucket(bucket, timeline.bucketSeconds, locale)
            }
          />
        )}
      </div>

      <div className='grid border-t lg:grid-cols-[minmax(0,1fr)_15rem]'>
        <div className='min-w-0 p-2 sm:p-3'>
          {timeline ? (
            <SpendRanking
              label={t('Spend by model')}
              rows={rankingRows}
              colorOf={colorOf}
              activeSeries={activeSeries}
              onActiveSeriesChange={setActiveSeries}
              emptyText={t('No model calls in this period')}
            />
          ) : (
            <div className='flex flex-col gap-3 p-2'>
              <Skeleton className='h-8 w-full' />
              <Skeleton className='h-8 w-full' />
              <Skeleton className='h-8 w-2/3' />
            </div>
          )}
        </div>
        <dl className='bg-muted/30 grid grid-cols-2 content-start gap-x-4 gap-y-4 border-t p-4 sm:grid-cols-3 sm:p-6 lg:grid-cols-1 lg:border-t-0 lg:border-l'>
          {stats.map((stat) => (
            <div key={stat.key} className='flex min-w-0 flex-col gap-1'>
              <dt className='text-muted-foreground truncate text-xs'>
                {stat.label}
              </dt>
              <dd className='truncate text-base font-semibold tabular-nums'>
                {stat.value ?? <Skeleton className='h-6 w-20' />}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
}
