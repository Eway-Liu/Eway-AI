import { useQuery } from '@tanstack/react-query'
import { useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { ErrorState } from '@/components/error-state'
import { SectionPageLayout } from '@/components/layout'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import {
  GroupMetric,
  StatusBlock,
  StatusLegend,
} from '@/features/group-status'
import { fillHourlyStatus } from '@/features/group-status/lib/history'
import {
  formatCacheRate,
  formatLatency,
  formatThroughput,
} from '@/features/performance-metrics/lib/format'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'

import {
  getChannelPerformance,
  type ChannelPerformance,
  type ChannelPerformanceItem,
} from './api'

// Narrow containers stack the channel, its labelled numbers and the hourly
// blocks; GroupMetric switches its labels at the same width.
const ROW_GRID =
  'grid grid-cols-4 gap-x-3 gap-y-2 @min-[54rem]:grid-cols-[minmax(7.5rem,1.4fr)_minmax(9rem,2fr)_repeat(7,minmax(4.25rem,0.6fr))] @min-[54rem]:items-center'

export function ChannelPerformancePage() {
  const { t } = useTranslation()
  return (
    <SectionPageLayout>
      <SectionPageLayout.Title>
        {t('Channel performance')}
      </SectionPageLayout.Title>
      <SectionPageLayout.Content>
        <ChannelPerformancePanel />
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}

type ModelGroup = {
  model: string
  requestCount: number
  items: ChannelPerformanceItem[]
}

function groupByModel(items: ChannelPerformanceItem[]): ModelGroup[] {
  const groups = new Map<string, ModelGroup>()
  for (const item of items) {
    const group = groups.get(item.model) ?? {
      model: item.model,
      requestCount: 0,
      items: [],
    }
    group.requestCount += item.request_count
    group.items.push(item)
    groups.set(item.model, group)
  }
  for (const group of groups.values()) {
    group.items.sort(
      (a, b) => b.priority - a.priority || b.request_count - a.request_count
    )
  }
  return [...groups.values()].sort((a, b) => b.requestCount - a.requestCount)
}

export function ChannelPerformancePanel() {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const query = useQuery({
    queryKey: ['channel-performance'],
    queryFn: getChannelPerformance,
    refetchInterval: 30_000,
    retry: false,
  })
  const groups = useMemo(
    () => groupByModel(query.data?.items ?? []),
    [query.data]
  )

  if (query.isPending) {
    return (
      <div className='flex flex-col gap-3 py-4'>
        <Skeleton className='h-24 w-full rounded-2xl' />
        <Skeleton className='h-24 w-full rounded-2xl' />
      </div>
    )
  }
  if (query.isError) {
    return (
      <ErrorState
        className='min-h-0 py-8'
        title={t('Statistics unavailable')}
        description={t('Channel performance could not be loaded.')}
        onRetry={() => void query.refetch()}
      />
    )
  }

  // A model match keeps all its channels, so they stay comparable; a channel
  // match shows that channel for every model it serves.
  const needle = search.trim().toLowerCase()
  const visible = groups.flatMap((group) => {
    if (group.model.toLowerCase().includes(needle)) return [group]
    const items = group.items.filter(
      (item) =>
        item.channel_name.toLowerCase().includes(needle) ||
        `#${item.channel_id}` === needle
    )
    return items.length > 0 ? [{ ...group, items }] : []
  })

  return (
    <div>
      <Input
        type='search'
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder={t('Search models or channels')}
        aria-label={t('Search models or channels')}
        className='mb-3 sm:max-w-xs'
      />
      <RoutingModeNote mode={query.data.routing_mode} />
      {visible.length > 0 ? (
        <>
          <StatusLegend />
          <div className='flex flex-col gap-4'>
            {visible.map((group) => (
              <ModelSection
                key={group.model}
                group={group}
                windowEnd={query.data.window_end}
              />
            ))}
          </div>
        </>
      ) : (
        <p className='text-muted-foreground py-4 text-sm'>
          {needle ? t('No results found') : t('No channel requests yet')}
        </p>
      )}
    </div>
  )
}

function RoutingModeNote(props: { mode: ChannelPerformance['routing_mode'] }) {
  const { t } = useTranslation()
  let note = t(
    'Performance routing is off. Effective time and circuit breakers are for reference only.'
  )
  if (props.mode === 'on') {
    note = t(
      'Performance routing is on. Within a priority, channels with a shorter effective time come first.'
    )
  } else if (props.mode === 'observe') {
    note = t(
      'Performance routing is observing. Effective time and circuit breakers do not affect requests yet.'
    )
  }
  return (
    <div className='text-muted-foreground mb-3 space-y-1 text-xs'>
      <p>{note}</p>
      <p>
        {t(
          'Last 24 hours, counted per attempt and without channel tests. Effective time is the recent waiting time, raised by failures and cache misses.'
        )}
      </p>
    </div>
  )
}

function ModelSection(props: { group: ModelGroup; windowEnd: number }) {
  const { t } = useTranslation()
  const headers = [
    t('Requests'),
    t('Success rate'),
    t('Avg TTFT'),
    t('Avg TPS'),
    t('Cache hit rate'),
    t('Effective time'),
    t('In progress'),
  ]
  return (
    <section
      aria-label={props.group.model}
      className='bg-card @container rounded-2xl border px-4 pt-3 pb-2 shadow-xs sm:px-6'
    >
      <h2 className='text-sm font-medium wrap-anywhere'>{props.group.model}</h2>
      <div
        className={cn(
          ROW_GRID,
          'text-muted-foreground hidden border-b py-2 text-xs @min-[54rem]:grid'
        )}
      >
        <span>{t('Channel')}</span>
        <span>{t('Hourly request success')}</span>
        {headers.map((header) => (
          <span key={header} className='text-right'>
            {header}
          </span>
        ))}
      </div>
      {props.group.items.map((item) => (
        <ChannelRow
          key={item.channel_id}
          item={item}
          share={item.request_count / props.group.requestCount}
          windowEnd={props.windowEnd}
        />
      ))}
    </section>
  )
}

function ChannelRow(props: {
  item: ChannelPerformanceItem
  share: number
  windowEnd: number
}) {
  const { t } = useTranslation()
  const { item } = props
  const hours = useMemo(
    () => fillHourlyStatus(item.series, props.windowEnd),
    [item.series, props.windowEnd]
  )
  return (
    <div className={cn(ROW_GRID, 'border-b py-3 last:border-b-0')}>
      <div className='col-span-4 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm @min-[54rem]:col-span-1'>
        <span className='font-medium wrap-anywhere'>{item.channel_name}</span>
        <ChannelState state={item.state} />
        <span className='text-muted-foreground w-full text-xs tabular-nums'>
          #{item.channel_id} · {t('Priority')} {item.priority}
        </span>
      </div>
      <div
        className='order-last col-span-4 flex min-w-0 gap-[3px] @min-[54rem]:order-none @min-[54rem]:col-span-1'
        role='img'
        aria-label={t('Hourly history for {{group}}', {
          group: item.channel_name,
        })}
      >
        {hours.map((hour) => (
          <StatusBlock key={hour.ts} hour={hour} />
        ))}
      </div>
      <GroupMetric label={t('Requests')}>
        <span>
          {formatNumber(item.request_count)}{' '}
          <span className='text-xs whitespace-nowrap'>
            ({Math.round(props.share * 100)}%)
          </span>
        </span>
      </GroupMetric>
      <GroupMetric label={t('Success rate')}>
        <span className='text-foreground font-medium'>
          {item.success_rate.toFixed(2)}%
        </span>
      </GroupMetric>
      <GroupMetric label={t('Avg TTFT')}>
        {formatLatency(item.avg_ttft_ms)}
      </GroupMetric>
      <GroupMetric label={t('Avg TPS')}>
        {formatThroughput(item.avg_tps)}
      </GroupMetric>
      <GroupMetric label={t('Cache hit rate')}>
        {formatCacheRate(item.cache_rate)}
      </GroupMetric>
      <GroupMetric label={t('Effective time')}>
        {item.cost_seconds === null ? '—' : `${item.cost_seconds.toFixed(1)}s`}
      </GroupMetric>
      <GroupMetric label={t('In progress')}>
        {formatNumber(item.in_flight)}
      </GroupMetric>
    </div>
  )
}

function ChannelState(props: {
  state: ChannelPerformanceItem['state']
}): ReactNode {
  const { t } = useTranslation()
  switch (props.state) {
    case 'open':
      return <Badge variant='destructive'>{t('Circuit open')}</Badge>
    case 'insufficient':
      return <Badge variant='secondary'>{t('Few recent samples')}</Badge>
    default:
      return <Badge variant='outline'>{t('Normal')}</Badge>
  }
}
