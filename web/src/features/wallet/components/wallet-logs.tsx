import { useQuery } from '@tanstack/react-query'
import { History, RefreshCw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  StaticDataTable,
  type StaticDataTableColumn,
} from '@/components/data-table'
import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { TitledCard } from '@/components/ui/titled-card'
import { toIntlLocale } from '@/i18n/languages'
import { api } from '@/lib/api'
import { formatQuotaWithCurrency } from '@/lib/currency'
import { formatNumber } from '@/lib/format'
import { requireServerSuccess } from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

import { getPaymentMethodName, getStatusConfig } from '../lib/billing'
import type { TopupStatus } from '../types'

type WalletLog = {
  id: number
  kind: string
  created_at: number
  quota: number
  money: number
  count: number
  trade_no: string
  payment_method: string
  status: string
  balance_after?: number | null
  snapshot_at?: number
  adjustment_mode?: string
  display_amount?: string
  amount_unavailable?: boolean
}

function beijingDate(timestamp: number) {
  return new Date(timestamp + 8 * 3600000).toISOString().slice(0, 10)
}

export function WalletLogs(props: { initialOpen?: boolean }) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const userId = useAuthStore((state) => state.auth.user?.id)
  const [opened, setOpened] = useState(!!props.initialOpen)
  const [start, setStart] = useState(() =>
    beijingDate(Date.now() - 6 * 86400000)
  )
  const [end, setEnd] = useState(() => beijingDate(Date.now()))
  const [kind, setKind] = useState('all')
  const [filters, setFilters] = useState(() => ({ start, end, kind, page: 1 }))
  const [error, setError] = useState('')
  const container = useRef<HTMLDivElement>(null)
  const query = useQuery({
    queryKey: ['wallet-logs', userId, filters],
    enabled: opened,
    staleTime: 60000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
    queryFn: async ({ signal }) => {
      const response = await api.get('/api/user/wallet/logs', {
        params: {
          start_date: filters.start,
          end_date: filters.end,
          kind: filters.kind,
          page: filters.page,
        },
        signal,
      })
      return requireServerSuccess(response.data).data as {
        items: WalletLog[]
        has_more: boolean
      }
    },
  })
  useEffect(() => {
    if (props.initialOpen) {
      setOpened(true)
      container.current?.scrollIntoView({ block: 'start' })
    }
  }, [props.initialOpen])

  const apply = () => {
    const span = (Date.parse(end) - Date.parse(start)) / 86400000
    if (!start || !end || !Number.isFinite(span) || span < 0 || span >= 31) {
      setError(t('Choose a date range of up to 31 days'))
      return
    }
    setError('')
    setFilters({ start, end, kind, page: 1 })
    setOpened(true)
  }
  const kindLabels: Record<string, string> = {
    all: t('All'),
    topup: t('Online top-up'),
    redemption: t('Redemption code top-up'),
    consumption: t('Daily consumption'),
    adjustment: t('Administrator adjustment'),
    rebate: t('Referral rebate'),
    signup_bonus: t('Sign-up bonus'),
    invitation_bonus: t('Invitation bonus'),
    checkin: t('Check-in reward'),
    transfer: t('Invitation reward transfer'),
    subscription: t('Subscription purchase'),
    refund: t('Refund'),
    balance_change: t('Other balance change'),
    other: t('Other balance changes'),
  }
  const kinds = [
    'all',
    'redemption',
    'consumption',
    'adjustment',
    'checkin',
    'rebate',
    'other',
  ].map((value) => ({ value, label: kindLabels[value] }))
  const dateFormat = new Intl.DateTimeFormat(locale, {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  const columns: StaticDataTableColumn<WalletLog>[] = [
    {
      id: 'time',
      header: t('Time'),
      cell: (row) =>
        row.kind === 'consumption'
          ? beijingDate(row.created_at * 1000)
          : dateFormat.format(new Date(row.created_at * 1000)),
    },
    {
      id: 'type',
      header: t('Type'),
      cell: (row) => kindLabels[row.kind] || kindLabels.balance_change,
    },
    {
      id: 'amount',
      header: t('Amount'),
      className: 'text-right',
      cellClassName: 'text-right',
      cell: (row) => {
        if (row.amount_unavailable) {
          return (
            <span className='text-muted-foreground'>
              {t('Amount unavailable')}
            </span>
          )
        }
        const amount = row.kind === 'consumption' ? -row.quota : row.quota
        const isCredit = amount > 0 || !!row.display_amount
        return (
          <span
            className={
              amount < 0
                ? 'text-foreground tabular-nums'
                : 'text-success tabular-nums'
            }
          >
            {isCredit && row.status === 'success' ? '+' : ''}
            {row.display_amount || formatQuotaWithCurrency(amount, { locale })}
          </span>
        )
      },
    },
    {
      id: 'details',
      header: t('Details'),
      cell: (row) => {
        if (row.kind === 'redemption') {
          return t('Code ID: {{id}}', { id: row.id })
        }
        if (row.kind === 'consumption') {
          return t('{{formatted}} requests', {
            count: row.count,
            formatted: formatNumber(row.count, locale),
          })
        }
        if (row.kind === 'adjustment') {
          if (row.adjustment_mode === 'add') return t('Balance increased')
          if (row.adjustment_mode === 'subtract') return t('Balance decreased')
          return t('Balance set by administrator')
        }
        if (row.kind === 'subscription') return t('Paid from balance')
        if (row.kind === 'balance_change') {
          return row.quota < 0 ? t('Balance decreased') : t('Balance increased')
        }
        if (row.kind !== 'topup') return t('Credited to balance')
        const status = getStatusConfig(row.status as TopupStatus)
        return (
          <span className='block max-w-64 truncate' title={row.trade_no}>
            {getPaymentMethodName(row.payment_method, t)} · {row.trade_no}
            {row.status !== 'success' && (
              <StatusBadge variant={status.variant}>
                {t(status.label)}
              </StatusBadge>
            )}
          </span>
        )
      },
    },
    {
      id: 'balance',
      header: t('Recorded balance'),
      className: 'text-right',
      cellClassName: 'text-right',
      cell: (row) => {
        if (
          row.kind === 'consumption' &&
          beijingDate(row.created_at * 1000) === beijingDate(Date.now())
        ) {
          return (
            <span className='text-muted-foreground'>{t('Not settled')}</span>
          )
        }
        if (row.balance_after == null) {
          return (
            <span className='text-muted-foreground'>{t('No snapshot')}</span>
          )
        }
        return (
          <span
            className='tabular-nums'
            title={
              row.snapshot_at
                ? t('Balance captured at {{time}}', {
                    time: dateFormat.format(new Date(row.snapshot_at * 1000)),
                  })
                : undefined
            }
          >
            {formatQuotaWithCurrency(row.balance_after, { locale })}
          </span>
        )
      },
    },
  ]

  return (
    <div id='wallet-logs' ref={container} className='scroll-mt-4'>
      <TitledCard
        title={t('Wallet logs')}
        description={t(
          'Balance changes and daily consumption · Beijing time (UTC+8)'
        )}
        icon={<History className='size-4' />}
        disableHoverEffect
        contentClassName='space-y-4'
      >
        <div className='flex flex-wrap items-end gap-3'>
          <div className='space-y-1.5'>
            <Label htmlFor='wallet-log-kind'>{t('Type')}</Label>
            <Select
              value={kind}
              onValueChange={(value) => value && setKind(value)}
              items={kinds}
            >
              <SelectTrigger id='wallet-log-kind' className='w-44'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {kinds.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
          <div className='space-y-1.5'>
            <Label htmlFor='wallet-log-start'>{t('Start date')}</Label>
            <Input
              id='wallet-log-start'
              type='date'
              value={start}
              onChange={(event) => setStart(event.target.value)}
              className='w-40'
            />
          </div>
          <div className='space-y-1.5'>
            <Label htmlFor='wallet-log-end'>{t('End date')}</Label>
            <Input
              id='wallet-log-end'
              type='date'
              value={end}
              onChange={(event) => setEnd(event.target.value)}
              className='w-40'
            />
          </div>
          <Button onClick={apply} disabled={query.isFetching}>
            {opened ? t('Apply filters') : t('Load wallet logs')}
          </Button>
          {opened && (
            <Button
              variant='outline'
              onClick={() => query.refetch()}
              disabled={query.isFetching}
              aria-label={t('Refresh')}
            >
              <RefreshCw className='size-4' />
            </Button>
          )}
        </div>
        {error && (
          <p role='alert' className='text-destructive text-sm'>
            {error}
          </p>
        )}
        <p className='text-muted-foreground text-xs'>
          {t(
            'Up to 31 days per query. Daily consumption may be delayed. Daily balances are database snapshots near midnight and may exclude pending usage deductions; missing historical snapshots are unavailable.'
          )}{' '}
          {t('Historical reward amounts use their recorded currency.')}
        </p>
        {!opened && (
          <p className='text-muted-foreground py-6 text-center text-sm'>
            {t('Select filters and load your wallet logs.')}
          </p>
        )}
        {opened && query.isPending && <LoadingState />}
        {opened && query.isError && (
          <ErrorState onRetry={() => query.refetch()} />
        )}
        {opened && query.isSuccess && (
          <>
            <StaticDataTable
              columns={columns}
              data={query.data.items}
              getRowKey={(row) => `${row.kind}-${row.id}-${row.created_at}`}
              emptyContent={<EmptyState className='min-h-32' />}
            />
            <nav
              aria-label={t('Wallet log pagination')}
              className='flex items-center justify-end gap-3 text-sm'
            >
              <Button
                variant='outline'
                size='sm'
                aria-label={t('Previous page')}
                disabled={filters.page === 1 || query.isFetching}
                onClick={() =>
                  setFilters({ ...filters, page: filters.page - 1 })
                }
              >
                {t('Previous')}
              </Button>
              <span aria-live='polite'>
                {t('Page')} {filters.page}
              </span>
              <Button
                variant='outline'
                size='sm'
                aria-label={t('Next page')}
                disabled={
                  !query.data.has_more ||
                  filters.page >= 500 ||
                  query.isFetching
                }
                onClick={() =>
                  setFilters({ ...filters, page: filters.page + 1 })
                }
              >
                {t('Next')}
              </Button>
            </nav>
          </>
        )}
      </TitledCard>
    </div>
  )
}
