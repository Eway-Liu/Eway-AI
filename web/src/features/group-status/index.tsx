import { useQuery } from '@tanstack/react-query'
import { Activity, CalendarDays, CircleAlert } from 'lucide-react'
import { useMemo, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { Main } from '@/components/layout'
import { LoadingState } from '@/components/loading-state'
import { getGroupStatus } from '@/features/group-status/api'
import { createGroupStatusDemoData } from '@/features/group-status/lib/demo-data'
import { fillHourlyStatus } from '@/features/group-status/lib/history'
import type {
  GroupStatusGroup,
  HourlyGroupStatus,
} from '@/features/group-status/types'
import { formatNumber } from '@/lib/format'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'

const LOW_SAMPLE_THRESHOLD = 20
const HISTORY_HOURS = 24
const GROUP_STATUS_GRID =
  'grid grid-cols-[minmax(5rem,0.8fr)_minmax(0,1.5fr)_minmax(4.5rem,auto)] items-center gap-3 @min-[44rem]:grid-cols-[minmax(10rem,1.2fr)_minmax(16rem,2fr)_minmax(8rem,auto)_minmax(7rem,auto)] @min-[44rem]:gap-4'

export function GroupStatusPage(props: { demo?: boolean }) {
  const { t } = useTranslation()
  const statusQuery = useQuery({
    queryKey: ['group-status', HISTORY_HOURS, props.demo === true],
    queryFn: async () => {
      if (props.demo) return createGroupStatusDemoData(HISTORY_HOURS)
      return requireServerSuccess(await getGroupStatus(HISTORY_HOURS))
    },
    staleTime: 60_000,
    retry: false,
  })
  const groups = useMemo(
    () => statusQuery.data?.data.groups ?? [],
    [statusQuery.data]
  )
  let historyContent: ReactNode
  if (statusQuery.isLoading) {
    historyContent = <LoadingState message={t('Loading group history...')} />
  } else if (statusQuery.isError) {
    historyContent = (
      <ErrorState
        title={t('Statistics unavailable')}
        description={t('Group status could not be loaded.')}
        onRetry={() => void statusQuery.refetch()}
      />
    )
  } else if (groups.length === 0) {
    historyContent = (
      <EmptyState
        icon={CalendarDays}
        title={t('No group history available')}
        description={t('No request samples were found in this period.')}
      />
    )
  } else {
    historyContent = (
      <div>
        {groups.map((group) => (
          <GroupStatusRow
            key={group.group}
            group={group}
            windowEnd={statusQuery.data?.data.window_end ?? 0}
          />
        ))}
      </div>
    )
  }

  return (
    <Main
      id='content'
      aria-labelledby='group-status-title'
      tabIndex={0}
      className='block overflow-y-auto'
    >
      <div className='mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6'>
        <header className='flex flex-wrap items-start justify-between gap-4 border-b pb-5'>
          <div className='min-w-0'>
            <div className='flex items-center gap-2'>
              <Activity className='text-primary size-5' aria-hidden='true' />
              <h1 id='group-status-title' className='text-lg font-semibold'>
                {t('Group status')}
              </h1>
            </div>
            <p className='text-muted-foreground mt-1 max-w-2xl text-sm'>
              {t('Request success history for your available groups.')}
            </p>
          </div>
          <span className='text-muted-foreground rounded-md border px-3 py-1.5 text-sm'>
            {t('Last 24 hours')}
          </span>
        </header>

        {props.demo && (
          <div
            className='flex items-center gap-2 border-l-2 border-amber-500 bg-amber-500/10 px-3 py-2 text-sm'
            role='status'
          >
            <CircleAlert
              className='size-4 shrink-0 text-amber-600'
              aria-hidden='true'
            />
            <span>
              {t('Demo data is shown. It does not reflect live traffic.')}
            </span>
          </div>
        )}

        <section
          className='@container'
          aria-label={t('Group availability history')}
        >
          <div
            className={cn(
              GROUP_STATUS_GRID,
              'bg-workspace text-muted-foreground sticky top-0 z-10 border-b py-2 text-xs font-medium'
            )}
          >
            <span>{t('Group')}</span>
            <span>{t('Hourly request success')}</span>
            <span className='text-right'>{t('Success rate')}</span>
            <span className='hidden text-right @min-[44rem]:block'>
              {t('Requests')}
            </span>
          </div>

          {historyContent}
        </section>

        <p className='text-muted-foreground border-t pt-3 text-xs'>
          {t(
            'Rates are calculated from sampled requests. Empty hours indicate no samples, not downtime.'
          )}
        </p>
      </div>
    </Main>
  )
}

function GroupStatusRow(props: { group: GroupStatusGroup; windowEnd: number }) {
  const { t } = useTranslation()
  const visibleHours = useMemo(
    () => fillHourlyStatus(props.group.series, props.windowEnd),
    [props.group.series, props.windowEnd]
  )
  const lowSample = props.group.request_count < LOW_SAMPLE_THRESHOLD

  return (
    <div className={cn(GROUP_STATUS_GRID, 'border-b py-4')}>
      <span className='min-w-0 font-medium wrap-anywhere'>
        {props.group.group}
      </span>
      <div
        className='flex min-w-0 items-center gap-1 overflow-x-auto py-1'
        role='img'
        aria-label={t('Hourly history for {{group}}', {
          group: props.group.group,
        })}
      >
        {visibleHours.map((hour) => (
          <StatusBar key={hour.ts} hour={hour} />
        ))}
      </div>
      <span className='text-right font-mono text-sm tabular-nums'>
        {lowSample || props.group.success_rate === null
          ? t('Insufficient sample')
          : `${props.group.success_rate.toFixed(2)}%`}
      </span>
      <span className='text-muted-foreground hidden text-right font-mono text-xs tabular-nums @min-[44rem]:block'>
        {formatNumber(props.group.request_count)}
      </span>
    </div>
  )
}

function StatusBar(props: { hour: HourlyGroupStatus }) {
  const { t } = useTranslation()
  const unknown = props.hour.requestCount < 5 || props.hour.successRate === null
  const rate = props.hour.successRate
  let statusClass = 'bg-muted'
  if (!unknown && rate !== null) {
    if (rate >= 99) {
      statusClass = 'bg-emerald-500'
    } else if (rate >= 95) {
      statusClass = 'bg-amber-500'
    } else {
      statusClass = 'bg-rose-500'
    }
  }
  const time = new Date(props.hour.ts * 1000)
    .toISOString()
    .slice(0, 13)
    .replace('T', ' ')
  const label = unknown
    ? t('{{time}} UTC: no samples', { time })
    : t('{{time}} UTC: {{rate}}% success from {{count}} requests', {
        time,
        rate: rate?.toFixed(2),
        count: props.hour.requestCount,
      })

  return (
    <span
      title={label}
      aria-label={label}
      className={cn('h-6 w-2.5 shrink-0 rounded-[2px]', statusClass)}
    />
  )
}
