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
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { History, RefreshCw } from 'lucide-react'
import { Fragment, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { StaticDataTable } from '@/components/data-table'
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
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { TitledCard } from '@/components/ui/titled-card'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { toIntlLocale } from '@/i18n/languages'
import { api } from '@/lib/api'
import { formatQuotaWithCurrency } from '@/lib/currency'
import { formatNumber } from '@/lib/format'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

import { getPaymentMethodName } from '../lib/billing'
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
  status: TopupStatus
  balance_after?: number | null
  snapshot_at?: number
  adjustment_mode?: string
  display_amount?: string
  amount_unavailable?: boolean
}

type RangePreset = '7d' | '30d' | 'custom'

const DAY_MS = 86400000
const MAX_RANGE_DAYS = 31

function beijingDate(timestamp: number) {
  return new Date(timestamp + 8 * 3600000).toISOString().slice(0, 10)
}

function presetRange(preset: Exclude<RangePreset, 'custom'>) {
  const days = preset === '7d' ? 7 : 30
  return {
    start: beijingDate(Date.now() - (days - 1) * DAY_MS),
    end: beijingDate(Date.now()),
  }
}

/* The running-balance spine: a hairline through the balance column that
   links every row's balance dot, so the ledger reads top to bottom. */
function BalanceRail() {
  return (
    <span
      aria-hidden='true'
      className='bg-primary/30 absolute inset-y-0 right-3 w-px translate-x-1/2 sm:right-4'
    />
  )
}

export function WalletLogs(props: { initialOpen?: boolean }) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const userId = useAuthStore((state) => state.auth.user?.id)
  const [kind, setKind] = useState('all')
  const [preset, setPreset] = useState<RangePreset>('7d')
  const [custom, setCustom] = useState(() => presetRange('7d'))
  const [page, setPage] = useState(1)
  const container = useRef<HTMLDivElement>(null)

  const range = preset === 'custom' ? custom : presetRange(preset)
  const span = (Date.parse(range.end) - Date.parse(range.start)) / DAY_MS
  const rangeValid =
    !!range.start &&
    !!range.end &&
    Number.isFinite(span) &&
    span >= 0 &&
    span < MAX_RANGE_DAYS
  const filters = { start: range.start, end: range.end, kind, page }

  const query = useQuery({
    queryKey: ['wallet-logs', userId, filters],
    enabled: rangeValid,
    placeholderData: keepPreviousData,
    staleTime: 60000,
    refetchOnWindowFocus: 'always',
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
      container.current?.scrollIntoView({ block: 'start' })
    }
  }, [props.initialOpen])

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
    'topup',
    'redemption',
    'consumption',
    'adjustment',
    'checkin',
    'rebate',
    'other',
  ].map((value) => ({ value, label: kindLabels[value] }))
  const timeFormat = new Intl.DateTimeFormat(locale, {
    timeZone: 'Asia/Shanghai',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  const dateTimeFormat = new Intl.DateTimeFormat(locale, {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  const dayFormat = new Intl.DateTimeFormat(locale, {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'short',
  })
  const today = beijingDate(Date.now())

  const rowTime = (row: WalletLog) =>
    row.kind === 'consumption'
      ? t('All day')
      : timeFormat.format(new Date(row.created_at * 1000))

  const renderAmount = (row: WalletLog) => {
    if (row.kind === 'topup' && row.status !== 'success') {
      return (
        <StatusBadge variant='danger' copyable={false}>
          {t('Failed')}
        </StatusBadge>
      )
    }
    if (row.amount_unavailable) {
      return (
        <span className='text-muted-foreground'>{t('Amount unavailable')}</span>
      )
    }
    const amount = row.kind === 'consumption' ? -row.quota : row.quota
    const isCredit = amount > 0 || !!row.display_amount
    return (
      <span
        className={cn(
          'tabular-nums',
          amount < 0 ? 'text-foreground' : 'text-success'
        )}
      >
        {isCredit && row.status === 'success' ? '+' : ''}
        {row.display_amount || formatQuotaWithCurrency(amount, { locale })}
      </span>
    )
  }

  const renderDetails = (row: WalletLog) => {
    if (row.kind === 'redemption') return t('Code ID: {{id}}', { id: row.id })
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
    return (
      <span className='block max-w-64 truncate' title={row.trade_no}>
        {getPaymentMethodName(row.payment_method, t)} {row.trade_no}
      </span>
    )
  }

  const renderBalance = (row: WalletLog) => {
    const unsettled =
      row.kind === 'consumption' && beijingDate(row.created_at * 1000) === today
    const recorded = !unsettled && row.balance_after != null
    let value = (
      <span className='text-muted-foreground'>
        {unsettled ? t('Not settled') : t('No snapshot')}
      </span>
    )
    if (recorded) {
      value = (
        <span
          className='tabular-nums'
          title={
            row.snapshot_at
              ? t('Balance captured at {{time}}', {
                  time: dateTimeFormat.format(new Date(row.snapshot_at * 1000)),
                })
              : undefined
          }
        >
          {formatQuotaWithCurrency(row.balance_after as number, { locale })}
        </span>
      )
    }
    return (
      <>
        {value}
        <BalanceRail />
        <span
          aria-hidden='true'
          className={cn(
            'absolute top-1/2 right-3 size-2 sm:right-4 translate-x-1/2 -translate-y-1/2 rounded-full',
            recorded
              ? 'bg-primary'
              : 'border-muted-foreground/60 bg-card border'
          )}
        />
      </>
    )
  }

  const groups: { day: string; rows: WalletLog[] }[] = []
  for (const row of query.data?.items ?? []) {
    const day = beijingDate(row.created_at * 1000)
    const last = groups.at(-1)
    if (last?.day === day) {
      // Daily consumption carries the end-of-day balance, so it heads its day.
      if (row.kind === 'consumption') last.rows.unshift(row)
      else last.rows.push(row)
    } else {
      groups.push({ day, rows: [row] })
    }
  }

  const selectPreset = (value: RangePreset) => {
    if (value === 'custom' && preset !== 'custom') setCustom(range)
    setPreset(value)
    setPage(1)
  }
  const updateCustom = (field: 'start' | 'end', value: string) => {
    setCustom({ ...custom, [field]: value })
    setPage(1)
  }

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
              onValueChange={(value) => {
                if (!value) return
                setKind(value)
                setPage(1)
              }}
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
            <span id='wallet-log-range' className='block text-sm font-medium'>
              {t('Date Range')}
            </span>
            <ToggleGroup
              aria-labelledby='wallet-log-range'
              variant='outline'
              size='lg'
              value={[preset]}
              onValueChange={(value) => {
                const next = value[0] as RangePreset | undefined
                if (next) selectPreset(next)
              }}
            >
              <ToggleGroupItem value='7d'>{t('Last 7 days')}</ToggleGroupItem>
              <ToggleGroupItem value='30d'>{t('Last 30 days')}</ToggleGroupItem>
              <ToggleGroupItem value='custom'>{t('Custom')}</ToggleGroupItem>
            </ToggleGroup>
          </div>
          {preset === 'custom' && (
            <>
              <div className='space-y-1.5'>
                <Label htmlFor='wallet-log-start'>{t('Start date')}</Label>
                <Input
                  id='wallet-log-start'
                  type='date'
                  value={custom.start}
                  max={custom.end || undefined}
                  aria-invalid={!rangeValid}
                  aria-describedby={
                    rangeValid ? undefined : 'wallet-log-range-error'
                  }
                  onChange={(event) =>
                    updateCustom('start', event.target.value)
                  }
                  className='w-40'
                />
              </div>
              <div className='space-y-1.5'>
                <Label htmlFor='wallet-log-end'>{t('End date')}</Label>
                <Input
                  id='wallet-log-end'
                  type='date'
                  value={custom.end}
                  min={custom.start || undefined}
                  max={today}
                  aria-invalid={!rangeValid}
                  aria-describedby={
                    rangeValid ? undefined : 'wallet-log-range-error'
                  }
                  onChange={(event) => updateCustom('end', event.target.value)}
                  className='w-40'
                />
              </div>
            </>
          )}
          <Button
            variant='outline'
            size='icon'
            onClick={() => query.refetch()}
            disabled={!rangeValid || query.isFetching}
            aria-label={t('Refresh')}
            className='ml-auto'
          >
            <RefreshCw
              className={cn('size-4', query.isFetching && 'animate-spin')}
            />
          </Button>
        </div>
        {!rangeValid && (
          <p
            id='wallet-log-range-error'
            role='alert'
            className='text-destructive text-sm'
          >
            {t('Choose a date range of up to 31 days')}
          </p>
        )}
        {rangeValid && query.isPending && <LoadingState />}
        {rangeValid && query.isError && (
          <ErrorState onRetry={() => query.refetch()} />
        )}
        {rangeValid && query.isSuccess && (
          <>
            <StaticDataTable
              className={cn(
                'motion-safe:transition-opacity',
                query.isFetching && 'opacity-60'
              )}
            >
              <TableHeader>
                <TableRow>
                  <TableHead className='hidden sm:table-cell'>
                    {t('Time')}
                  </TableHead>
                  <TableHead>{t('Type')}</TableHead>
                  <TableHead className='hidden md:table-cell'>
                    {t('Details')}
                  </TableHead>
                  <TableHead className='text-right'>{t('Amount')}</TableHead>
                  <TableHead className='pr-7 text-right sm:pr-9'>
                    {t('Balance after')}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {groups.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={5}>
                      <EmptyState className='min-h-32' />
                    </TableCell>
                  </TableRow>
                )}
                {groups.map((group) => (
                  <Fragment key={group.day}>
                    <TableRow className='bg-muted/40 hover:bg-muted/40'>
                      <TableCell
                        colSpan={5}
                        className='text-muted-foreground relative h-8 py-1 text-xs font-medium'
                      >
                        <time dateTime={group.day}>
                          {dayFormat.format(
                            new Date(`${group.day}T00:00:00+08:00`)
                          )}
                        </time>
                        <BalanceRail />
                      </TableCell>
                    </TableRow>
                    {group.rows.map((row) => (
                      <TableRow key={`${row.kind}-${row.id}-${row.created_at}`}>
                        <TableCell className='text-muted-foreground hidden align-top tabular-nums sm:table-cell md:align-middle'>
                          {rowTime(row)}
                        </TableCell>
                        <TableCell className='align-top md:align-middle'>
                          <span className='font-medium'>
                            {kindLabels[row.kind] || kindLabels.balance_change}
                          </span>
                          <span className='text-muted-foreground mt-0.5 flex max-w-28 gap-1.5 text-xs sm:max-w-64 md:hidden'>
                            <span className='shrink-0 tabular-nums sm:hidden'>
                              {rowTime(row)}
                            </span>
                            <span className='min-w-0 truncate'>
                              {renderDetails(row)}
                            </span>
                          </span>
                        </TableCell>
                        <TableCell className='text-muted-foreground hidden md:table-cell'>
                          {renderDetails(row)}
                        </TableCell>
                        <TableCell className='text-right align-top md:align-middle'>
                          {renderAmount(row)}
                        </TableCell>
                        <TableCell className='relative pr-7 text-right align-top sm:pr-9 md:align-middle'>
                          {renderBalance(row)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </Fragment>
                ))}
              </TableBody>
            </StaticDataTable>
            <nav
              aria-label={t('Wallet log pagination')}
              className='flex items-center justify-end gap-3 text-sm'
            >
              <Button
                variant='outline'
                size='sm'
                aria-label={t('Previous page')}
                disabled={page === 1 || query.isFetching}
                onClick={() => setPage(page - 1)}
              >
                {t('Previous')}
              </Button>
              <span aria-live='polite'>
                {t('Page')} {page}
              </span>
              <Button
                variant='outline'
                size='sm'
                aria-label={t('Next page')}
                disabled={
                  !query.data.has_more || page >= 500 || query.isFetching
                }
                onClick={() => setPage(page + 1)}
              >
                {t('Next')}
              </Button>
            </nav>
          </>
        )}
        <p className='text-muted-foreground text-xs'>
          {t(
            'Up to 31 days per query. Daily consumption may be delayed. Daily balances are database snapshots near midnight and may exclude pending usage deductions; missing historical snapshots are unavailable.'
          )}{' '}
          {t('Historical reward amounts use their recorded currency.')}
        </p>
      </TitledCard>
    </div>
  )
}
