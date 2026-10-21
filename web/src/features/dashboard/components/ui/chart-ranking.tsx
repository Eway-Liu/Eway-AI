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

import { EmptyState } from '@/components/empty-state'
import { Button } from '@/components/ui/button'
import { formatNumber } from '@/lib/format'

import { useDashboardChartTheme } from '../../hooks/use-dashboard-chart-theme'
import { dashboardSeriesColor } from '../../lib/charts'
import type { DashboardChartItem } from '../../types'

export function ChartRanking(props: {
  items: DashboardChartItem[]
  label: string
}) {
  const { t } = useTranslation()
  const theme = useDashboardChartTheme()
  const [expanded, setExpanded] = useState(false)
  const items = expanded ? props.items : props.items.slice(0, 10)
  const maximum = props.items[0]?.value || 1
  if (props.items.length === 0) return <EmptyState />
  return (
    <div className='p-4 sm:p-5' role='group' aria-label={props.label}>
      <ol className='max-h-80 space-y-4 overflow-y-auto pr-2'>
        {items.map((item, index) => (
          <li
            key={item.label}
            className='grid grid-cols-[1.5rem_minmax(0,1fr)] gap-2 text-xs'
          >
            <span className='text-muted-foreground pt-0.5 tabular-nums'>
              {index + 1}
            </span>
            <div className='min-w-0'>
              <div className='mb-1.5 flex items-baseline gap-3'>
                <span className='min-w-0 flex-1 font-medium break-all'>
                  {item.label}
                </span>
                <span className='shrink-0 tabular-nums'>{item.display}</span>
                <span className='text-muted-foreground w-12 shrink-0 text-right tabular-nums'>
                  {formatNumber(item.share ?? 0)}%
                </span>
              </div>
              <div
                className='bg-muted h-1.5 overflow-hidden rounded-full'
                aria-hidden='true'
              >
                <div
                  className='h-full rounded-full'
                  style={{
                    width: `${(item.value / maximum) * 100}%`,
                    backgroundColor: dashboardSeriesColor(
                      item.label,
                      theme.palette
                    ),
                  }}
                />
              </div>
            </div>
          </li>
        ))}
      </ol>
      {props.items.length > 10 && (
        <Button
          variant='ghost'
          size='sm'
          className='mt-3'
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? t('Show less') : t('View all')}
        </Button>
      )}
    </div>
  )
}
