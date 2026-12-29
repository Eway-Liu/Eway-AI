import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Fingerprint } from 'lucide-react'
import { useMemo, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { ErrorState } from '@/components/error-state'
import { SectionPageLayout } from '@/components/layout'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { getGroupStatus } from '@/features/group-status/api'
import { fillHourlyStatus } from '@/features/group-status/lib/history'
import type {
  GroupStatusGroup,
  HourlyGroupStatus,
} from '@/features/group-status/types'
import {
  formatCacheRate,
  formatLatency,
  formatThroughput,
} from '@/features/performance-metrics/lib/format'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'

const MIN_GROUP_REQUEST_COUNT = 2
const MIN_HOUR_REQUEST_COUNT = 5
const HISTORY_HOURS = 24
// Narrow containers stack the group name, the labelled numbers and the hourly
// blocks, because the column headers only fit in wide ones.
const GROUP_STATUS_GRID =
  'grid grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,1fr)] gap-x-3 gap-y-2 @min-[54rem]:gap-x-4 @min-[54rem]:grid-cols-[minmax(7rem,1fr)_minmax(16rem,2.6fr)_repeat(4,5.5rem)] @min-[54rem]:items-center'
const BLOCKS_CELL = 'col-span-4 @min-[54rem]:col-span-1 @min-[54rem]:order-none'
// Block times are read in China Standard Time (UTC+8) as a 24-hour clock.
const BLOCK_TIME_FORMAT = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Shanghai',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

export function GroupStatusPage() {
  const { t } = useTranslation()

  return (
    <SectionPageLayout>
      <SectionPageLayout.Title>
        {t('Performance Monitor')}
      </SectionPageLayout.Title>
      <SectionPageLayout.Content>
        <GroupStatusPanel />
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}

export function GroupStatusPanel() {
  const { t } = useTranslation()
  const statusQuery = useQuery({
    queryKey: ['group-status', HISTORY_HOURS],
    queryFn: async () =>
      requireServerSuccess(await getGroupStatus(HISTORY_HOURS)),
    staleTime: 60_000,
    retry: false,
  })
  const groups = useMemo(
    () => statusQuery.data?.data.groups ?? [],
    [statusQuery.data]
  )

  let content: ReactNode
  if (statusQuery.isLoading) {
    content = (
      <div className='flex flex-col gap-3 py-4'>
        <Skeleton className='h-6 w-full' />
        <Skeleton className='h-6 w-full' />
      </div>
    )
  } else if (statusQuery.isError) {
    content = (
      <ErrorState
        className='min-h-0 py-8'
        title={t('Statistics unavailable')}
        description={t('Group status could not be loaded.')}
        onRetry={() => void statusQuery.refetch()}
      />
    )
  } else if (groups.length === 0) {
    content = (
      <p className='text-muted-foreground py-4 text-sm'>
        {t('No group history available')}
      </p>
    )
  } else {
    content = groups.map((group) => (
      <GroupStatusRow
        key={group.group}
        group={group}
        windowEnd={statusQuery.data?.data.window_end ?? 0}
        hasProvenance={group.group === statusQuery.data?.data.provenance_group}
      />
    ))
  }

  return (
    <section aria-label={t('Performance Monitor')}>
      {groups.length > 0 && <StatusLegend />}
      <div className='bg-card @container rounded-2xl border px-4 pb-2 shadow-xs sm:px-6'>
        <div
          className={cn(
            GROUP_STATUS_GRID,
            'text-muted-foreground hidden border-b py-2 text-xs @min-[54rem]:grid'
          )}
        >
          <span>{t('Group')}</span>
          <span>{t('Hourly request success')}</span>
          <span className='text-right'>{t('Success rate')}</span>
          <span className='text-right'>{t('Avg TTFT')}</span>
          <span className='text-right'>{t('Avg TPS')}</span>
          <span className='text-right'>{t('Cache hit rate')}</span>
        </div>
        {content}
      </div>
    </section>
  )
}

/** What the block colors mean. */
export function StatusLegend() {
  const { t } = useTranslation()
  const items = [
    { className: 'bg-emerald-500', label: '≥ 90%' },
    { className: 'bg-amber-500', label: '70–90%' },
    { className: 'bg-rose-500', label: '< 70%' },
    { className: 'bg-muted ring-border ring-1', label: t('No samples') },
  ]
  return (
    <ul className='text-muted-foreground mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums'>
      {items.map((item) => (
        <li key={item.label} className='flex items-center gap-1.5'>
          <span
            aria-hidden
            className={cn('h-3 w-1.5 rounded-[2px]', item.className)}
          />
          {item.label}
        </li>
      ))}
    </ul>
  )
}

function GroupStatusRow(props: {
  group: GroupStatusGroup
  windowEnd: number
  hasProvenance: boolean
}) {
  const { t } = useTranslation()
  const visibleHours = useMemo(
    () => fillHourlyStatus(props.group.series, props.windowEnd),
    [props.group.series, props.windowEnd]
  )
  const successRate = props.group.success_rate
  const insufficientSample =
    props.group.request_count < MIN_GROUP_REQUEST_COUNT || successRate === null

  return (
    <div className={cn(GROUP_STATUS_GRID, 'border-b py-3 last:border-b-0')}>
      <div className='col-span-4 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium @min-[54rem]:col-span-1'>
        <span className='min-w-0 wrap-anywhere'>{props.group.group}</span>
        {props.hasProvenance && (
          <Button
            variant='outline'
            size='xs'
            render={<Link to='/group-status/provenance' />}
          >
            <Fingerprint data-icon='inline-start' aria-hidden='true' />
            {t('Provenance')}
          </Button>
        )}
      </div>
      <div
        className={cn('order-last flex min-w-0 gap-[3px]', BLOCKS_CELL)}
        role='img'
        aria-label={t('Hourly history for {{group}}', {
          group: props.group.group,
        })}
      >
        {visibleHours.map((hour) => (
          <StatusBlock key={hour.ts} hour={hour} />
        ))}
      </div>
      <GroupMetric label={t('Success rate')}>
        <span
          className={
            insufficientSample
              ? 'text-muted-foreground opacity-90'
              : 'font-medium tabular-nums'
          }
        >
          {insufficientSample
            ? t('Insufficient sample')
            : `${successRate.toFixed(2)}%`}
        </span>
      </GroupMetric>
      <GroupMetric label={t('Avg TTFT')}>
        {insufficientSample ? '—' : formatLatency(props.group.avg_ttft_ms)}
      </GroupMetric>
      <GroupMetric label={t('Avg TPS')}>
        {insufficientSample ? '—' : formatThroughput(props.group.avg_tps)}
      </GroupMetric>
      <GroupMetric label={t('Cache hit rate')}>
        {insufficientSample ? '—' : formatCacheRate(props.group.cache_rate)}
      </GroupMetric>
    </div>
  )
}

export function GroupMetric(props: { label: string; children: ReactNode }) {
  return (
    <div
      className='text-muted-foreground flex min-w-0 flex-col justify-between text-sm tabular-nums @min-[54rem]:text-right'
      title={props.label}
    >
      <span className='text-xs @min-[54rem]:hidden'>{props.label}</span>
      {props.children}
    </div>
  )
}

export function StatusBlock(props: { hour: HourlyGroupStatus }) {
  const { t } = useTranslation()
  const rate = props.hour.successRate
  const unknown =
    props.hour.requestCount < MIN_HOUR_REQUEST_COUNT || rate === null
  let statusClass = 'bg-muted'
  if (!unknown) {
    if (rate >= 90) {
      statusClass = 'bg-emerald-500'
    } else if (rate >= 70) {
      statusClass = 'bg-amber-500'
    } else {
      statusClass = 'bg-rose-500'
    }
  }
  const time = BLOCK_TIME_FORMAT.format(props.hour.ts * 1000)
  const label = unknown
    ? t('{{time}}: no samples', { time })
    : t(
        '{{time}}: {{rate}}% success, {{ttft}} average TTFT, {{tps}} average TPS, {{cache}} cache hit rate',
        {
          time,
          rate: rate.toFixed(2),
          ttft: formatLatency(props.hour.avgTtftMs),
          tps: formatThroughput(props.hour.avgTps),
          cache: formatCacheRate(props.hour.cacheRate),
        }
      )

  return (
    <span
      title={label}
      aria-label={label}
      className={cn('h-6 min-w-1 flex-1 rounded-[2px]', statusClass)}
    />
  )
}
