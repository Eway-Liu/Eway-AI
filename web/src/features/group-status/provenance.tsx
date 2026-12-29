import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import type {
  ColumnDef,
  ColumnFiltersState,
  PaginationState,
} from '@tanstack/react-table'
import { ArrowLeft } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { DataTablePage, useDataTable } from '@/components/data-table'
import { ErrorState } from '@/components/error-state'
import { SectionPageLayout } from '@/components/layout'
import { StatusBadge, type StatusVariant } from '@/components/status-badge'
import { Progress } from '@/components/ui/progress'
import { getGroupProvenance } from '@/features/group-status/api'
import type {
  ProvenanceAccount,
  ProvenanceQuota,
  ProvenanceResponse,
} from '@/features/group-status/types'
import { useMediaQuery } from '@/hooks'
import { formatDateTimeStr, formatNumber } from '@/lib/format'
import { requireServerSuccess } from '@/lib/server-error-message'

// The upstream refreshes its list about this often.
const REFRESH_MS = 15_000

type AccountStatus = { value: string; label: string; variant: StatusVariant }

const OTHER_STATUS: AccountStatus = {
  value: 'other',
  label: 'Other',
  variant: 'neutral',
}

// Accounts are listed in this order, so the ones in service come first.
const STATUSES: AccountStatus[] = [
  { value: 'normal', label: 'Normal', variant: 'success' },
  { value: 'limited', label: 'Limited', variant: 'warning' },
  { value: 'error', label: 'Error', variant: 'danger' },
  { value: 'disabled', label: 'Disabled', variant: 'neutral' },
  OTHER_STATUS,
  { value: 'banned', label: 'Banned', variant: 'danger' },
]

const QUOTA_FILTERS = [
  { value: 'available', label: 'Quota available' },
  { value: 'used_up', label: 'Quota used up' },
]

// The site owner shows only the weekly quotas of these plans. The upstream can
// still limit such an account by its 5-hour quota, so quotaState counts it.
const HIDES_FIVE_HOUR_QUOTA = /\b(max|ultra)\b/i

function statusOf(account: ProvenanceAccount) {
  return (
    STATUSES.find((status) => status.value === account.status) ?? OTHER_STATUS
  )
}

function quotaState(account: ProvenanceAccount) {
  const limits = [account.quotas?.five_hour, account.quotas?.seven_day].filter(
    (quota) => quota !== undefined
  )
  if (limits.length === 0) return 'unknown'
  return limits.some((quota) => quota.percent >= 100) ? 'used_up' : 'available'
}

function matchesSelection(
  row: { getValue: (columnId: string) => unknown },
  columnId: string,
  selected: string[]
) {
  return selected.includes(String(row.getValue(columnId)))
}

function formatTime(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : formatDateTimeStr(date)
}

export function GroupProvenancePage() {
  const { t } = useTranslation()
  const query = useQuery({
    queryKey: ['group-provenance'],
    queryFn: async () => requireServerSuccess(await getGroupProvenance()),
    refetchInterval: REFRESH_MS,
    retry: false,
    meta: { errorToast: false },
  })
  const data = query.data?.data

  return (
    <SectionPageLayout>
      <SectionPageLayout.Breadcrumb>
        <Link
          to='/group-status'
          className='text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm'
        >
          <ArrowLeft className='size-4' aria-hidden='true' />
          {t('Performance Monitor')}
        </Link>
      </SectionPageLayout.Breadcrumb>
      <SectionPageLayout.Title>
        {data ? `${data.group} · ${t('Provenance')}` : t('Provenance')}
      </SectionPageLayout.Title>
      <SectionPageLayout.Actions>
        {data && (
          <span className='text-muted-foreground text-xs tabular-nums'>
            {t('Updated at {{time}}', { time: formatTime(data.accounts_at) })}
          </span>
        )}
      </SectionPageLayout.Actions>
      <SectionPageLayout.Content>
        {query.isError && !data ? (
          <ErrorState
            className='min-h-0 py-8'
            title={t('Statistics unavailable')}
            description={t('Provenance data could not be loaded.')}
            onRetry={() => void query.refetch()}
          />
        ) : (
          <ProvenanceContent data={data} outdated={query.isError} />
        )}
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}

function ProvenanceContent(props: {
  data?: ProvenanceResponse['data']
  outdated: boolean
}) {
  const { t } = useTranslation()
  const isMobile = useMediaQuery('(max-width: 640px)')
  const [search, setSearch] = useState('')
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([])
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: 20,
  })
  const { data } = props
  const accounts = useMemo(
    () =>
      [...(data?.accounts ?? [])].sort(
        (a, b) => STATUSES.indexOf(statusOf(a)) - STATUSES.indexOf(statusOf(b))
      ),
    [data?.accounts]
  )
  const columns = useMemo<ColumnDef<ProvenanceAccount, unknown>[]>(
    () => [
      {
        id: 'account',
        accessorFn: (account) =>
          `${account.id} ${account.name} ${account.email}`,
        header: t('Account'),
        meta: { mobileTitle: true },
        cell: ({ row }) => (
          <div className='min-w-0'>
            <div className='font-medium'>{row.original.name}</div>
            <div className='text-muted-foreground text-xs wrap-anywhere'>
              {row.original.email}
            </div>
          </div>
        ),
      },
      {
        id: 'status',
        accessorFn: (account) => statusOf(account).value,
        header: t('Status'),
        meta: { mobileBadge: true },
        enableGlobalFilter: false,
        filterFn: matchesSelection,
        cell: ({ row }) => {
          const status = statusOf(row.original)
          return (
            <StatusBadge
              label={
                row.original.status === 'banned' && row.original.banned_today
                  ? t('Banned today')
                  : t(status.label)
              }
              variant={status.variant}
              copyable={false}
            />
          )
        },
      },
      {
        accessorKey: 'plan',
        header: t('Subscription type'),
        enableGlobalFilter: false,
      },
      {
        id: 'quota',
        accessorFn: quotaState,
        header: t('Quota used'),
        enableGlobalFilter: false,
        filterFn: matchesSelection,
        cell: ({ row }) => (
          <div className='grid w-full gap-1.5 sm:min-w-56 sm:auto-cols-fr sm:grid-flow-col sm:gap-3'>
            {!HIDES_FIVE_HOUR_QUOTA.test(row.original.plan) && (
              <QuotaMeter
                label={t('5 hours')}
                quota={row.original.quotas?.five_hour}
              />
            )}
            <QuotaMeter
              label={t('7 days')}
              quota={row.original.quotas?.seven_day}
            />
            <QuotaMeter label='Fable' quota={row.original.quotas?.fable} />
          </div>
        ),
      },
      {
        accessorKey: 'created_at',
        header: t('Created'),
        enableGlobalFilter: false,
        cell: ({ row }) => (
          <span className='text-muted-foreground text-xs tabular-nums'>
            {formatTime(row.original.created_at)}
          </span>
        ),
      },
    ],
    [t]
  )

  const toFirstPage = () =>
    setPagination((previous) => ({ ...previous, pageIndex: 0 }))
  const ensurePageInRange = useCallback((pageCount: number) => {
    setPagination((previous) =>
      previous.pageIndex < Math.max(1, pageCount)
        ? previous
        : { ...previous, pageIndex: Math.max(0, pageCount - 1) }
    )
  }, [])
  const { table } = useDataTable({
    data: accounts,
    columns,
    getRowId: (account) => String(account.id),
    enableSorting: false,
    manualFiltering: false,
    manualPagination: false,
    // Each refresh brings new rows and must not send the reader to page one.
    autoResetPageIndex: false,
    globalFilterFn: 'includesString',
    globalFilter: search,
    onGlobalFilterChange: (updater) => {
      setSearch(updater)
      toFirstPage()
    },
    columnFilters,
    onColumnFiltersChange: (updater) => {
      setColumnFilters(updater)
      toFirstPage()
    },
    pagination,
    onPaginationChange: setPagination,
    ensurePageInRange,
  })

  return (
    <div className='flex flex-col gap-3'>
      {data && <ProvenanceSummary data={data} />}
      {data && (data.stale || props.outdated) && (
        <p role='status' className='text-warning text-sm'>
          {t('The latest data could not be loaded. Showing the last update.')}
        </p>
      )}
      <DataTablePage
        table={table}
        columns={columns}
        isLoading={!data}
        fixedHeight={false}
        compactPagination={isMobile}
        emptyTitle={t('No accounts found')}
        toolbarProps={{
          searchPlaceholder: t('Search accounts or emails'),
          filters: [
            { columnId: 'status', title: t('Status'), options: STATUSES },
            { columnId: 'quota', title: t('Quota'), options: QUOTA_FILTERS },
          ],
        }}
      />
    </div>
  )
}

function ProvenanceSummary(props: { data: ProvenanceResponse['data'] }) {
  const { t } = useTranslation()
  const { summary, ban_stats: banStats } = props.data
  const items = [
    { label: t('Total'), value: formatNumber(summary.total) },
    { label: t('Normal'), value: formatNumber(summary.normal) },
    { label: t('Limited'), value: formatNumber(summary.limited) },
    { label: t('Banned'), value: formatNumber(summary.banned) },
    {
      label: t('Banned today'),
      value: `${formatNumber(banStats.today_banned)} (${banStats.today_rate.toFixed(2)}%)`,
    },
  ]
  return (
    <dl className='bg-card grid grid-cols-2 gap-x-4 gap-y-3 rounded-2xl border px-4 py-3 shadow-xs sm:grid-cols-5 sm:px-6'>
      {items.map((item) => (
        <div key={item.label}>
          <dt className='text-muted-foreground text-xs'>{item.label}</dt>
          <dd className='text-lg font-semibold tabular-nums'>{item.value}</dd>
        </div>
      ))}
    </dl>
  )
}

function QuotaMeter(props: { label: string; quota?: ProvenanceQuota }) {
  const { t } = useTranslation()
  const { quota } = props
  return (
    <div
      className='min-w-0 space-y-1 text-xs tabular-nums'
      title={
        quota && t('Resets at {{time}}', { time: formatTime(quota.reset_at) })
      }
    >
      <div className='flex flex-wrap justify-between gap-x-1'>
        <span className='text-muted-foreground'>{props.label}</span>
        <span>{quota ? `${quota.percent.toFixed(1)}%` : '—'}</span>
      </div>
      {quota && (
        <Progress
          value={Math.min(100, Math.max(0, quota.percent))}
          aria-label={props.label}
        />
      )}
    </div>
  )
}
