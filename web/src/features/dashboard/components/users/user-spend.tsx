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
import { RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { toIntlLocale } from '@/i18n/languages'
import { formatCompactNumber, formatNumber, formatQuota } from '@/lib/format'
import { cn } from '@/lib/utils'

import { useDashboardChartTheme } from '../../hooks/use-dashboard-chart-theme'
import { useSpendTimeline } from '../../hooks/use-spend-timeline'
import type { DashboardRangeSelection } from '../../types'
import { SpendRangeControl } from '../ui/spend-range-control'
import { SpendRanking } from '../ui/spend-ranking'

/** How many of the biggest spenders the concentration line names. */
const HEAD_USERS = 3

/**
 * Site-wide spend for administrators: who spent it, when, and how much of it
 * comes from the few biggest users.
 */
export function UserSpend() {
  const { t, i18n } = useTranslation()
  const theme = useDashboardChartTheme()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const [selection, setSelection] = useState<DashboardRangeSelection>({
    mode: 'preset',
    preset: 'today',
  })

  const spendQuery = useSpendTimeline({ source: 'users', selection })
  const timeline = spendQuery.data?.timeline
  const totals = timeline?.totals
  const groups = timeline?.groups ?? []

  const colorOf = () => theme.palette[0]

  const headShare = groups
    .slice(0, HEAD_USERS)
    .reduce((sum, group) => sum + group.share, 0)
  let concentration: string | null = null
  if (groups.length > HEAD_USERS) {
    concentration = t(
      'The top {{users}} users account for {{share}}% of spend',
      {
        users: HEAD_USERS,
        share: formatNumber(Math.round(headShare), locale),
      }
    )
  }

  const stats = [
    {
      key: 'users',
      label: t('Active users'),
      value: timeline ? formatNumber(groups.length, locale) : null,
    },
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
      key: 'cache-read',
      label: t('Cache Read'),
      value: totals ? formatCompactNumber(totals.cacheRead, locale) : null,
    },
    {
      key: 'cache-write',
      label: t('Cache Write'),
      value: totals ? formatCompactNumber(totals.cacheWrite, locale) : null,
    },
  ]

  return (
    <section
      className='bg-card overflow-hidden rounded-2xl border shadow-xs'
      aria-label={t('Site-wide spend')}
    >
      <div className='flex flex-col gap-6 p-4 sm:p-6'>
        <div className='flex flex-wrap items-start justify-between gap-x-6 gap-y-4'>
          <div className='flex min-w-0 flex-col gap-3'>
            <h3 className='text-muted-foreground text-sm font-medium'>
              {t('Site-wide spend')}
            </h3>
            {totals ? (
              <div className='text-5xl leading-none font-semibold tracking-tight tabular-nums sm:text-6xl'>
                {formatQuota(totals.quota)}
              </div>
            ) : (
              <Skeleton className='h-12 w-44' />
            )}
            {concentration && (
              <p className='text-muted-foreground text-sm'>{concentration}</p>
            )}
          </div>
          <div className='flex flex-wrap items-center justify-end gap-2'>
            <SpendRangeControl
              value={selection}
              onChange={(next) => {
                setSelection(next)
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

        <dl className='grid grid-cols-2 gap-x-6 gap-y-3 sm:flex sm:flex-wrap sm:gap-x-10'>
          {stats.map((stat) => (
            <div key={stat.key} className='flex min-w-0 flex-col gap-1'>
              <dt className='text-muted-foreground text-xs'>{stat.label}</dt>
              <dd className='text-base font-semibold tabular-nums'>
                {stat.value ?? <Skeleton className='h-6 w-16' />}
              </dd>
            </div>
          ))}
        </dl>

        {spendQuery.isError && !timeline && (
          <div
            role='alert'
            className='text-muted-foreground flex h-32 flex-col items-start justify-center gap-3 rounded-lg border border-dashed px-4 text-sm'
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
      </div>

      <div className='border-t p-2 sm:p-3'>
        {timeline ? (
          <SpendRanking
            numbered
            label={t('Spend by user')}
            rows={groups.map((group) => ({
              key: group.name,
              label: group.name,
              seriesKey: group.seriesKey,
              quota: group.quota,
              share: group.share,
              count: group.count,
              detail: `${formatCompactNumber(group.promptTokens + group.completionTokens, locale)} Token`,
            }))}
            colorOf={colorOf}
            activeSeries={null}
            onActiveSeriesChange={() => {}}
            emptyText={t('No one used the API in this period')}
          />
        ) : (
          <div className='flex flex-col gap-3 p-2'>
            <Skeleton className='h-8 w-full' />
            <Skeleton className='h-8 w-full' />
            <Skeleton className='h-8 w-2/3' />
          </div>
        )}
      </div>
    </section>
  )
}
