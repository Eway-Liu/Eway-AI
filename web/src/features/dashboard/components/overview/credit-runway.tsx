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
import { Link } from '@tanstack/react-router'
import { CreditCard } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { getUserQuotaDates } from '@/features/dashboard/api'
import { useStatus } from '@/hooks/use-status'
import { toIntlLocale } from '@/i18n/languages'
import { isCurrencyDisplayEnabled } from '@/lib/currency'
import { formatNumber, formatQuota } from '@/lib/format'
import { requireServerSuccess } from '@/lib/server-error-message'
import { computeTimeRange } from '@/lib/time'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

import {
  bucketHourlySpend,
  getRunwayDays,
  getRunwayHealth,
  RUNWAY_HORIZON_DAYS,
  type HourlySpend,
  type RunwayHealth,
} from '../../lib/runway'

const HEALTH_STYLE: Record<
  RunwayHealth,
  { labelKey: string; dot: string; text: string }
> = {
  healthy: { labelKey: 'Healthy', dot: 'bg-success', text: 'text-success' },
  caution: { labelKey: 'Low balance', dot: 'bg-warning', text: 'text-warning' },
  critical: {
    labelKey: 'Balance depleted',
    dot: 'bg-destructive',
    text: 'text-destructive',
  },
}

function RunwayStrip(props: {
  buckets: HourlySpend[]
  runwayDays: number | null
  runwayLabel: string
  health: RunwayHealth
}) {
  const { t, i18n } = useTranslation()
  const shouldReduceMotion = useReducedMotion()
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const hourFormat = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
  })

  const peak = Math.max(...props.buckets.map((bucket) => bucket.quota), 0)
  const total = props.buckets.reduce((sum, bucket) => sum + bucket.quota, 0)
  const lastIndex = props.buckets.length - 1
  const active = activeIndex === null ? null : props.buckets[activeIndex]
  const projectionWidth =
    props.runwayDays === null
      ? 100
      : Math.max(4, Math.min(props.runwayDays / RUNWAY_HORIZON_DAYS, 1) * 100)
  const healthStyle = HEALTH_STYLE[props.health]

  return (
    <div className='flex min-w-0 flex-col gap-2'>
      <div className='flex h-24 items-end gap-3 sm:h-28'>
        <div
          role='img'
          aria-label={`${t('Spend per hour over the last 24 hours')}: ${formatQuota(total)}`}
          className='flex h-full min-w-0 flex-1 items-end gap-[2px] sm:gap-[3px]'
          onMouseLeave={() => setActiveIndex(null)}
        >
          {props.buckets.map((bucket, index) => {
            const height = peak > 0 ? (bucket.quota / peak) * 100 : 0
            return (
              <motion.span
                key={bucket.start}
                className={cn(
                  'min-h-[2px] flex-1 origin-bottom rounded-t-[3px] transition-colors',
                  bucket.quota > 0 ? 'bg-primary/55' : 'bg-border',
                  index === lastIndex && bucket.quota > 0 && 'bg-primary',
                  index === activeIndex && 'bg-primary'
                )}
                style={{ height: `${height}%` }}
                initial={shouldReduceMotion ? false : { scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={{
                  duration: 0.35,
                  delay: index * 0.012,
                  ease: 'easeOut',
                }}
                onMouseEnter={() => setActiveIndex(index)}
              />
            )
          })}
        </div>

        <div className='border-border relative flex h-full w-[24%] max-w-48 min-w-20 shrink-0 flex-col justify-end border-l border-dashed pl-2'>
          <span
            className={cn(
              'mb-1.5 truncate text-xs font-medium tabular-nums',
              props.runwayDays === null
                ? 'text-muted-foreground'
                : healthStyle.text,
              props.health === 'critical' && healthStyle.text
            )}
          >
            {props.runwayLabel}
          </span>
          {props.health !== 'critical' && (
            <span
              className={cn(
                'block border-b-2 border-dashed',
                props.runwayDays === null
                  ? 'border-border'
                  : `border-current ${healthStyle.text}`
              )}
              style={{ width: `${projectionWidth}%` }}
              aria-hidden='true'
            />
          )}
        </div>
      </div>

      <div className='text-muted-foreground flex gap-3 text-xs'>
        <span className='flex min-w-0 flex-1 items-baseline justify-between gap-2'>
          <span aria-hidden='true'>{t('24h ago')}</span>
          <span
            className='min-w-0 truncate text-center tabular-nums'
            aria-live='polite'
          >
            {active && (
              <>
                <span className='text-foreground font-medium'>
                  {hourFormat.format(active.start * 1000)}
                </span>
                {'  '}
                {formatQuota(active.quota)}
                {'  '}
                {t('Request Count')} {formatNumber(active.requests)}
              </>
            )}
          </span>
          <span aria-hidden='true'>{t('Now')}</span>
        </span>
        <span
          className='w-[24%] max-w-48 min-w-20 shrink-0 pl-2'
          aria-hidden='true'
        >
          {t('Estimated days left')}
        </span>
      </div>
    </div>
  )
}

export function CreditRunway() {
  const { t } = useTranslation()
  const user = useAuthStore((state) => state.auth.user)
  const { status, loading } = useStatus()

  const remainQuota = Number(user?.quota ?? 0)
  const usedQuota = Number(user?.used_quota ?? 0)
  const requestCount = Number(user?.request_count ?? 0)

  const usageQuery = useQuery({
    queryKey: ['dashboard', 'overview', 'summary-sparklines', user?.id],
    queryFn: async () => {
      const range = computeTimeRange(1)
      const result = requireServerSuccess(
        await getUserQuotaDates({ ...range, default_time: 'hour' })
      )
      return { ...result, range }
    },
    staleTime: 60 * 1000,
  })

  const buckets = useMemo(() => {
    const range = usageQuery.data?.range ?? computeTimeRange(1)
    return bucketHourlySpend(
      usageQuery.data?.data ?? [],
      range.start_timestamp,
      range.end_timestamp
    )
  }, [usageQuery.data])

  const dailyUsage = buckets.reduce((sum, bucket) => sum + bucket.quota, 0)
  const runwayDays = getRunwayDays(remainQuota, dailyUsage)
  const health = getRunwayHealth(remainQuota, dailyUsage)
  const healthStyle = HEALTH_STYLE[health]

  const currencyEnabled =
    typeof status?.display_in_currency === 'boolean'
      ? status.display_in_currency
      : isCurrencyDisplayEnabled()

  let runwayLabel: string
  if (runwayDays !== null) {
    if (runwayDays < 1) runwayLabel = t('Less than 1 day left')
    else if (runwayDays > 999) runwayLabel = `999+ ${t('days')}`
    else runwayLabel = `~${formatNumber(Math.floor(runwayDays))} ${t('days')}`
  } else if (remainQuota <= 0) {
    runwayLabel = t('Balance depleted')
  } else {
    runwayLabel = t('No recent usage')
  }

  const stats = [
    {
      key: 'day',
      label: t('Last 24h usage'),
      value: usageQuery.isError ? '—' : formatQuota(dailyUsage),
    },
    {
      key: 'total',
      label: currencyEnabled ? t('Total consumed') : t('Total consumed quota'),
      value: formatQuota(usedQuota),
    },
    {
      key: 'requests',
      label: t('Request Count'),
      value: formatNumber(requestCount),
    },
  ]

  return (
    <section className='bg-card overflow-hidden rounded-2xl border shadow-xs'>
      <div className='grid gap-6 p-4 sm:p-6 lg:grid-cols-[minmax(12rem,auto)_minmax(0,1fr)] lg:gap-12'>
        <div className='flex flex-wrap items-end justify-between gap-3 lg:flex-col lg:flex-nowrap lg:items-start lg:justify-start'>
          <div className='flex w-full items-center gap-2'>
            <h3 className='text-muted-foreground text-sm font-medium'>
              {t('Credit remaining')}
            </h3>
            {!usageQuery.isError && (
              <span className='flex items-center gap-1.5 text-xs'>
                <span
                  className={cn('size-1.5 rounded-full', healthStyle.dot)}
                  aria-hidden='true'
                />
                <span className={healthStyle.text}>
                  {t(healthStyle.labelKey)}
                </span>
              </span>
            )}
          </div>
          {loading && !user ? (
            <Skeleton className='h-11 w-40' />
          ) : (
            <div className='text-4xl leading-none font-semibold tracking-tight tabular-nums sm:text-5xl'>
              {formatQuota(remainQuota)}
            </div>
          )}
          <Button
            variant='outline'
            size='sm'
            className='lg:mt-auto'
            render={<Link to='/wallet' />}
          >
            <CreditCard data-icon='inline-start' />
            {t('Recharge')}
          </Button>
        </div>

        {usageQuery.isPending && <Skeleton className='h-32 w-full' />}
        {usageQuery.isError && (
          <div
            role='alert'
            className='text-muted-foreground flex h-32 items-center rounded-lg border border-dashed px-4 text-sm'
          >
            {t('Statistics unavailable')}
          </div>
        )}
        {usageQuery.isSuccess && (
          <RunwayStrip
            buckets={buckets}
            runwayDays={runwayDays}
            runwayLabel={runwayLabel}
            health={health}
          />
        )}
      </div>

      <dl className='bg-muted/30 grid grid-cols-3 border-t'>
        {stats.map((stat, index) => (
          <div
            key={stat.key}
            className={cn(
              'flex min-w-0 flex-col gap-1 px-4 py-3 sm:px-6',
              index > 0 && 'border-l'
            )}
          >
            <dt className='text-muted-foreground truncate text-xs'>
              {stat.label}
            </dt>
            <dd className='truncate text-sm font-semibold tabular-nums sm:text-base'>
              {stat.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
