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
import { lazy, Suspense, useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { Skeleton } from '@/components/ui/skeleton'
import { useDashboardChartTheme } from '@/features/dashboard/hooks/use-dashboard-chart-theme'
import { VCHART_OPTION } from '@/lib/vchart'

// The chart library is over 500 KB on the wire, so the page shows its tables
// first and draws the charts once it has arrived.
const VChart = lazy(() =>
  import('@visactor/react-vchart').then((module) => ({
    default: module.VChart,
  }))
)

const TOOLTIP_MAX_ROWS = 10

type UsagePoint = { ts: string; label: string; name: string; value: number }

type StackedUsageChartProps = {
  title: string
  points: UsagePoint[]
  /** Series names, largest first. The largest sits at the bottom of a stack. */
  names: string[]
  formatValue: (value: number) => string
  formatAxis?: (value: number) => string
  /** Upper end of the value axis, for shares that always add up to it. */
  max?: number
  /** Lead the tooltip with the sum of the stack. */
  showTotal?: boolean
}

/** Stacked bars over time. Its colours match `useSeriesColors(names)`. */
export function StackedUsageChart(props: StackedUsageChartProps) {
  const { t } = useTranslation()
  const { mode, palette, other, label, grid, panel } = useDashboardChartTheme()
  const { points, names, formatValue, formatAxis, max, showTotal } = props

  const spec = useMemo(() => {
    if (points.length === 0) return null
    const order = new Map(names.map((name, index) => [name, index]))
    const values = [...points].sort(
      (a, b) =>
        a.ts.localeCompare(b.ts) ||
        (order.get(a.name) ?? 999) - (order.get(b.name) ?? 999)
    )
    const name = (datum: Record<string, unknown>) => String(datum?.name ?? '')
    const labelStyle = { fill: label, fontSize: 12 }

    return {
      type: 'bar' as const,
      data: [{ id: 'usage', values }],
      xField: 'label',
      yField: 'value',
      seriesField: 'name',
      stack: true,
      barMaxWidth: 40,
      legends: { visible: false },
      color: {
        specified: Object.fromEntries(
          names.map((item, index) => [item, palette[index] ?? other])
        ),
      },
      // A hairline keeps neighbours apart when both use the "other" colour.
      bar: { style: { stroke: panel, lineWidth: 1 } },
      axes: [
        {
          orient: 'bottom',
          label: { style: labelStyle, autoHide: true, autoLimit: true },
          tick: { visible: false },
        },
        {
          orient: 'left',
          max,
          label: {
            formatMethod: (value: number | string) =>
              (formatAxis ?? formatValue)(Number(value)),
            style: labelStyle,
          },
          grid: { visible: true, style: { stroke: grid } },
        },
      ],
      tooltip: {
        mark: {
          content: [
            {
              key: name,
              value: (datum: Record<string, unknown>) =>
                formatValue(Number(datum?.value) || 0),
            },
          ],
        },
        dimension: {
          title: {
            value: (datum: Record<string, unknown>) =>
              String(datum?.label ?? ''),
          },
          content: [
            {
              key: name,
              value: (datum: Record<string, unknown>) =>
                Number(datum?.value) || 0,
            },
          ],
          updateContent: (
            items: Array<{ key: string; value: string | number }>
          ) => {
            const sum = (rows: typeof items) =>
              rows.reduce((total, row) => total + (Number(row.value) || 0), 0)
            const sorted = items
              .filter((item) => Number(item.value) > 0)
              .sort((a, b) => Number(b.value) - Number(a.value))
            const overflow = sorted.slice(TOOLTIP_MAX_ROWS)
            const rows = sorted.slice(0, TOOLTIP_MAX_ROWS).map((item) => ({
              ...item,
              value: formatValue(Number(item.value)),
            }))
            if (overflow.length > 0) {
              rows.push({
                key: t('+{{count}} more', { count: overflow.length }),
                value: formatValue(sum(overflow)),
              })
            }
            if (showTotal) {
              rows.unshift({
                key: t('Total:'),
                value: formatValue(sum(sorted)),
              })
            }
            return rows
          },
        },
      },
      animation: false,
      background: 'transparent',
      theme: mode === 'dark' ? 'dark' : 'light',
    }
  }, [
    points,
    names,
    formatValue,
    formatAxis,
    max,
    showTotal,
    palette,
    other,
    label,
    grid,
    panel,
    mode,
    t,
  ])

  if (!spec) {
    return (
      <p className='text-muted-foreground bg-card rounded-xl border py-10 text-center text-sm'>
        {t('No history data available')}
      </p>
    )
  }

  return (
    <div className='h-60 sm:h-72' role='img' aria-label={props.title}>
      <Suspense fallback={<Skeleton className='size-full' />}>
        <VChart key={mode} spec={spec} option={VCHART_OPTION} />
      </Suspense>
    </div>
  )
}
