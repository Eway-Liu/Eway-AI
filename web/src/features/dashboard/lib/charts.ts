import { getCurrencyDisplay } from '@/lib/currency'
import { formatNumber } from '@/lib/format'
import type { TimeGranularity } from '@/lib/time'
import type { CurrencyConfig } from '@/stores/system-config-store'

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
import type {
  DashboardChartDetail,
  DashboardChartItem,
  ProcessedChartData,
  ProcessedUserChartData,
  QuotaDataItem,
  ResolvedDashboardRange,
} from '../types'
import {
  describeDashboardBucket,
  formatDashboardBucket,
  getDashboardBuckets,
} from './time-range'

type TFunction = (key: string) => string
type QuotaFormatter = (value: number, digits?: number) => string
type TooltipLine = {
  key: string
  value: string | number
  datum?: Record<string, unknown>
}
type Metrics = { quota: number; count: number }
export const DASHBOARD_SERIES_COLORS = [
  '#5278A4',
  '#3F827C',
  '#8571A4',
  '#A47D3E',
  '#A56573',
  '#668348',
]

export function dashboardSeriesColor(
  name: string,
  palette = DASHBOARD_SERIES_COLORS
): string {
  let hash = 2166136261
  for (const character of name) {
    hash = Math.imul(hash ^ (character.codePointAt(0) ?? 0), 16777619)
  }
  hash ^= hash >>> 16
  hash = Math.imul(hash, 0x85ebca6b)
  hash ^= hash >>> 13
  hash = Math.imul(hash, 0xc2b2ae35)
  hash = (hash ^ (hash >>> 16)) >>> 0
  // Preserve the theme's muted saturation/lightness, with more than six hues.
  const base = palette[hash % palette.length]
  const rgb = [1, 3, 5].map(
    (offset) => Number.parseInt(base.slice(offset, offset + 2), 16) / 255
  )
  const high = Math.max(...rgb)
  const low = Math.min(...rgb)
  const lightness = (high + low) / 2
  const saturation = (high - low) / (1 - Math.abs(2 * lightness - 1)) || 0
  return `hsl(${hash % 360},${Math.round(saturation * 100)}%,${Math.round(lightness * 100)}%)`
}

function quotaDisplay(
  rawQuota: number,
  digits = 4,
  display = getCurrencyDisplay()
): string {
  const { config, meta } = display
  if (meta.kind === 'tokens') return formatNumber(rawQuota)
  const rate = 'exchangeRate' in meta ? meta.exchangeRate : 1
  const symbol = 'symbol' in meta ? meta.symbol : '$'
  const value = (rawQuota / config.quotaPerUnit) * rate
  const fixed = value.toFixed(digits)
  if (Number.parseFloat(fixed) === 0 && rawQuota > 0 && value > 0) {
    return symbol + Math.pow(10, -digits).toFixed(digits)
  }
  return symbol + fixed
}

function aggregateChartRows(
  data: QuotaDataItem[],
  granularity: TimeGranularity,
  field: 'model_name' | 'username',
  range?: ResolvedDashboardRange
) {
  const totals = new Map<string, Metrics>()
  const buckets = new Map<string, Map<string, Metrics>>()
  const timestamps = new Map<string, number>()
  for (const row of data) {
    if (
      range &&
      (row.created_at < range.start_timestamp ||
        row.created_at >= Math.min(range.end_timestamp, range.queried_at))
    ) {
      continue
    }
    const name = row[field] || 'Unknown'
    const time = formatDashboardBucket(row.created_at, granularity)
    timestamps.set(
      time,
      Math.min(timestamps.get(time) ?? row.created_at, row.created_at)
    )
    const bucket = buckets.get(time) ?? new Map<string, Metrics>()
    const current = bucket.get(name) ?? { quota: 0, count: 0 }
    const total = totals.get(name) ?? { quota: 0, count: 0 }
    const quota = Number(row.quota) || 0
    const count = Number(row.count) || 0
    bucket.set(name, {
      quota: current.quota + quota,
      count: current.count + count,
    })
    buckets.set(time, bucket)
    totals.set(name, { quota: total.quota + quota, count: total.count + count })
  }
  if (range) {
    for (const timestamp of getDashboardBuckets(range, granularity)) {
      timestamps.set(formatDashboardBucket(timestamp, granularity), timestamp)
    }
  }
  const times = [...timestamps].sort((a, b) => a[1] - b[1])
  return { totals, buckets, times }
}

function chartDetails(
  aggregation: ReturnType<typeof aggregateChartRows>,
  metric: keyof Metrics,
  granularity: TimeGranularity,
  tt: TFunction,
  range: ResolvedDashboardRange | undefined,
  formatQuota: QuotaFormatter
): DashboardChartDetail[] {
  return aggregation.times.map(([time, timestamp]) => {
    const coverage = range
      ? describeDashboardBucket(timestamp, granularity, range)
      : null
    const items = [...(aggregation.buckets.get(time) ?? [])]
      .map(([label, value]) => ({
        label,
        value: value[metric],
        display:
          metric === 'quota'
            ? formatQuota(value.quota)
            : formatNumber(value.count),
      }))
      .sort((a, b) => b.value - a.value)
    const total = items.reduce((sum, item) => sum + item.value, 0)
    const future = Boolean(range && timestamp >= range.queried_at)
    return {
      key: time,
      title: coverage
        ? `${coverage.period} · ${tt(coverage.statusKey)} · ${tt('Beijing time')}`
        : time,
      totalLabel: tt(coverage?.totalKey ?? 'Total:'),
      totalDisplay:
        metric === 'quota' ? formatQuota(total) : formatNumber(total),
      total,
      items,
      future,
    }
  })
}

function timeTooltip(details: DashboardChartDetail[], tt: TFunction) {
  const byTime = new Map(details.map((detail) => [detail.key, detail]))
  const previews = new Map(
    details.map((detail) => {
      const lines = [{ key: detail.totalLabel, value: detail.totalDisplay }]
      lines.push(
        ...detail.items
          .slice(0, 5)
          .map((item) => ({ key: item.label, value: item.display }))
      )
      if (detail.items.length > 5) {
        lines.push({ key: tt('View all'), value: tt('Click for details') })
      }
      return [detail.key, lines]
    })
  )
  return {
    activeType: 'dimension',
    dimension: {
      title: {
        value: (datum: Record<string, unknown>) =>
          byTime.get(String(datum?.Time))?.title ?? datum?.Time,
      },
      content: [
        {
          key: (datum: Record<string, unknown>) => datum?.Model ?? datum?.User,
          value: (datum: Record<string, unknown>) =>
            datum?.rawQuota ?? datum?.Count ?? 0,
        },
      ],
      updateContent: (lines: TooltipLine[]) =>
        (previews.get(String(lines[0]?.datum?.Time)) ?? []).map((line) => ({
          ...line,
        })),
    },
  }
}

function trendSpec(
  values: Array<Record<string, unknown>>,
  yField: string,
  details: DashboardChartDetail[],
  tt: TFunction,
  monetary: boolean,
  formatQuota: QuotaFormatter
) {
  return {
    type: 'line',
    data: [{ id: 'trendData', values }],
    xField: 'Time',
    yField,
    point: {
      visible: values.filter((row) => row[yField] !== null).length === 1,
    },
    line: { style: { lineWidth: 2, curveType: 'linear' } },
    legends: { visible: false },
    axes: [
      {
        orient: 'bottom',
        type: 'band',
        label: {
          formatMethod: (value: string) => value.replace(/^\d{4}-/, ''),
        },
      },
      {
        orient: 'left',
        type: 'linear',
        min: 0,
        tickCount: 5,
        label: {
          formatMethod: (value: number) =>
            monetary ? formatQuota(value, 2) : formatNumber(value),
        },
      },
    ],
    tooltip: timeTooltip(details, tt),
    animation: false,
    select: false,
    background: 'transparent',
  }
}

export function processChartData(
  data: QuotaDataItem[],
  timeGranularity: TimeGranularity = 'day',
  t?: TFunction,
  _chartCornerRadius?: number,
  range?: ResolvedDashboardRange,
  currencyConfig?: CurrencyConfig
): ProcessedChartData {
  const tt = t ?? ((key: string) => key)
  const display = getCurrencyDisplay(currencyConfig)
  const formatQuota: QuotaFormatter = (value, digits = 4) =>
    quotaDisplay(value, digits, display)
  const aggregation = aggregateChartRows(
    data,
    timeGranularity,
    'model_name',
    range
  )
  const quotaDetails = chartDetails(
    aggregation,
    'quota',
    timeGranularity,
    tt,
    range,
    formatQuota
  )
  const callDetails = chartDetails(
    aggregation,
    'count',
    timeGranularity,
    tt,
    range,
    formatQuota
  )
  const quotaTotal = [...aggregation.totals.values()].reduce(
    (sum, item) => sum + item.quota,
    0
  )
  const callTotal = [...aggregation.totals.values()].reduce(
    (sum, item) => sum + item.count,
    0
  )
  const modelRanking = [...aggregation.totals]
    .map(([label, value]) => ({
      label,
      value: value.count,
      display: formatNumber(value.count),
      share: callTotal ? (value.count / callTotal) * 100 : 0,
    }))
    .sort((a, b) => b.value - a.value)
  const topModels = [...aggregation.totals]
    .sort((a, b) => b[1].quota - a[1].quota)
    .slice(0, 5)
    .map(([name]) => name)
  const topSet = new Set(topModels)
  const otherLabel = tt('Other')
  let otherKey = '__dashboard_other__'
  while (aggregation.totals.has(otherKey)) otherKey += '_'
  const domain = [...topModels]
  if (aggregation.totals.size > topModels.length) domain.push(otherKey)
  if (domain.length === 0) domain.push(tt('No data available'))
  const colors = Object.fromEntries(
    [...aggregation.totals.keys()].map((name) => [
      name,
      dashboardSeriesColor(name),
    ])
  )
  colors[otherKey] = '#8B8B84'
  const color = { type: 'ordinal', specified: colors }
  const barValues: Array<Record<string, unknown>> = []
  const quotaValues: Array<Record<string, unknown>> = []
  const countValues: Array<Record<string, unknown>> = []
  for (let index = 0; index < aggregation.times.length; index++) {
    const [Time] = aggregation.times[index]
    const bucket = aggregation.buckets.get(Time) ?? new Map<string, Metrics>()
    const quota = quotaDetails[index]
    const calls = callDetails[index]
    for (const Model of domain) {
      let rawQuota = bucket.get(Model)?.quota ?? 0
      if (Model === otherKey) {
        rawQuota = [...bucket].reduce(
          (sum, [name, value]) => sum + (topSet.has(name) ? 0 : value.quota),
          0
        )
      }
      barValues.push({
        Time,
        Model,
        rawQuota,
        Usage: rawQuota,
        PlotQuota: quota.future ? null : rawQuota,
        TimeSum: quota.total,
        PeriodTitle: quota.title,
        TotalKey: quota.totalLabel,
      })
    }
    quotaValues.push({
      Time,
      rawQuota: quota.total,
      Usage: quota.total,
      PlotQuota: quota.future ? null : quota.total,
      TimeSum: quota.total,
    })
    countValues.push({
      Time,
      Count: calls.total,
      PlotCount: calls.future ? null : calls.total,
    })
  }
  const spec_line = {
    ...trendSpec(barValues, 'PlotQuota', quotaDetails, tt, true, formatQuota),
    type: 'bar',
    seriesField: 'Model',
    stack: true,
    color,
    bar: { style: { cornerRadius: 2, stroke: null } },
    legends: {
      visible: true,
      orient: 'bottom',
      select: false,
      hover: true,
      item: {
        label: {
          formatMethod: (value: string) =>
            value === otherKey ? otherLabel : value,
        },
      },
    },
  }
  return {
    spec_line,
    spec_area: trendSpec(
      quotaValues,
      'PlotQuota',
      quotaDetails,
      tt,
      true,
      formatQuota
    ),
    spec_model_line: trendSpec(
      countValues,
      'PlotCount',
      callDetails,
      tt,
      false,
      formatQuota
    ),
    quotaDetails,
    callDetails,
    modelRanking,
    totalQuotaDisplay: formatQuota(quotaTotal, 2),
    totalCountDisplay: formatNumber(callTotal),
    hasData: aggregation.totals.size > 0,
  }
}

export function processUserChartData(
  data: QuotaDataItem[],
  timeGranularity: TimeGranularity = 'day',
  t?: TFunction,
  limit = 10,
  range?: ResolvedDashboardRange,
  currencyConfig?: CurrencyConfig
): ProcessedUserChartData {
  const tt = t ?? ((key: string) => key)
  const display = getCurrencyDisplay(currencyConfig)
  const formatQuota: QuotaFormatter = (value, digits = 4) =>
    quotaDisplay(value, digits, display)
  const all = aggregateChartRows(data, timeGranularity, 'username', range)
  const selected = [...all.totals]
    .sort((a, b) => b[1].quota - a[1].quota)
    .slice(0, limit)
  const names = new Set(selected.map(([name]) => name))
  const aggregation = aggregateChartRows(
    data.filter((row) => names.has(row.username || 'Unknown')),
    timeGranularity,
    'username',
    range
  )
  const details = chartDetails(
    aggregation,
    'quota',
    timeGranularity,
    tt,
    range,
    formatQuota
  )
  const total = selected.reduce((sum, [, value]) => sum + value.quota, 0)
  const ranking: DashboardChartItem[] = selected.map(([label, value]) => ({
    label,
    value: value.quota,
    display: formatQuota(value.quota, 2),
    share: total ? (value.quota / total) * 100 : 0,
  }))
  const values = details.map((detail) => ({
    Time: detail.key,
    rawQuota: detail.total,
    Usage: detail.total,
    PlotQuota: detail.future ? null : detail.total,
  }))
  return {
    spec_user_trend: trendSpec(
      values,
      'PlotQuota',
      details,
      tt,
      true,
      formatQuota
    ),
    details,
    ranking,
    totalDisplay: formatQuota(total, 2),
    hasData: selected.length > 0,
  }
}
