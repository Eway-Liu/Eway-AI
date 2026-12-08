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
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber, formatQuota } from '@/lib/format'
import { cn } from '@/lib/utils'

export interface SpendRankingRow {
  key: string
  label: string
  /** Chart series the row is drawn in; pointing at the row isolates it. */
  seriesKey: string
  quota: number
  share: number
  count: number
  /** Extra figure shown on wide screens, such as token totals. */
  detail?: string
  /** Full text for the hover title, e.g. the models folded into "other". */
  title?: string
}

const COLLAPSED_ROWS = 10

/**
 * Rows ranked by spend. Pointing at or focusing a row isolates its series in
 * the spend chart drawn with the same colors.
 */
export function SpendRanking(props: {
  label: string
  rows: SpendRankingRow[]
  colorOf: (seriesKey: string) => string
  activeSeries: string | null
  onActiveSeriesChange: (seriesKey: string | null) => void
  emptyText: string
  /** Show the place in the ranking before each row. */
  numbered?: boolean
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const [expanded, setExpanded] = useState(false)
  const top = props.rows[0]?.quota || 1
  const rows = expanded ? props.rows : props.rows.slice(0, COLLAPSED_ROWS)

  if (props.rows.length === 0) {
    return (
      <p className='text-muted-foreground px-2.5 py-6 text-sm'>
        {props.emptyText}
      </p>
    )
  }

  return (
    <div>
      <ol
        className='flex flex-col gap-0.5'
        aria-label={props.label}
        onMouseLeave={() => props.onActiveSeriesChange(null)}
      >
        {rows.map((row, index) => {
          const dimmed =
            props.activeSeries !== null && props.activeSeries !== row.seriesKey
          return (
            <li key={row.key}>
              <button
                type='button'
                aria-pressed={props.activeSeries === row.seriesKey}
                title={row.title ?? row.label}
                className={cn(
                  'hover:bg-muted/60 focus-visible:ring-ring/50 grid w-full items-center gap-x-4 gap-y-1.5 rounded-lg px-2.5 py-2 text-left transition-opacity outline-none focus-visible:ring-[3px]',
                  props.numbered
                    ? 'grid-cols-[1.25rem_minmax(0,1fr)_auto]'
                    : 'grid-cols-[minmax(0,1fr)_auto]',
                  dimmed && 'opacity-45'
                )}
                onMouseEnter={() => props.onActiveSeriesChange(row.seriesKey)}
                onFocus={() => props.onActiveSeriesChange(row.seriesKey)}
                onBlur={() => props.onActiveSeriesChange(null)}
              >
                {props.numbered && (
                  <span className='text-muted-foreground row-span-2 self-start pt-px text-xs tabular-nums'>
                    {index + 1}
                  </span>
                )}
                <span className='flex min-w-0 items-baseline gap-2'>
                  <span
                    className='size-2.5 shrink-0 translate-y-px rounded-[3px]'
                    style={{ backgroundColor: props.colorOf(row.seriesKey) }}
                    aria-hidden='true'
                  />
                  <span className='truncate text-sm font-medium'>
                    {row.label}
                  </span>
                  <span className='text-muted-foreground hidden shrink-0 text-xs tabular-nums sm:inline'>
                    {t('{{calls}} calls', {
                      calls: formatNumber(row.count, locale),
                    })}
                  </span>
                  {row.detail && (
                    <span className='text-muted-foreground hidden shrink-0 text-xs tabular-nums md:inline'>
                      {row.detail}
                    </span>
                  )}
                </span>
                <span className='text-sm font-semibold tabular-nums'>
                  {formatQuota(row.quota)}
                </span>
                <span
                  className='bg-muted ml-[1.125rem] h-1 overflow-hidden rounded-full'
                  aria-hidden='true'
                >
                  <span
                    className='block h-full rounded-full'
                    style={{
                      width: `${(row.quota / top) * 100}%`,
                      backgroundColor: props.colorOf(row.seriesKey),
                    }}
                  />
                </span>
                <span className='text-muted-foreground w-12 justify-self-end text-right text-xs tabular-nums'>
                  {formatNumber(Math.round(row.share * 10) / 10, locale)}%
                </span>
              </button>
            </li>
          )
        })}
      </ol>
      {props.rows.length > COLLAPSED_ROWS && (
        <Button
          variant='ghost'
          size='sm'
          className='mt-1 ml-1'
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded
            ? t('Show less')
            : t('Show all {{count}}', { count: props.rows.length })}
        </Button>
      )}
    </div>
  )
}
