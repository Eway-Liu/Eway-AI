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
import { describe, expect, test } from 'vitest'

import type { QuotaDataItem } from '@/features/dashboard/types'
import type { TimeGranularity } from '@/lib/time'
import type { CurrencyConfig } from '@/stores/system-config-store'

import {
  dashboardSeriesColor,
  processChartData,
  processUserChartData,
} from '../charts'

const cases: Array<{
  granularity: TimeGranularity
  start: string
  interval: number
  labels: string[]
}> = [
  {
    granularity: 'hour',
    start: '2025-12-31T20:00:00+08:00',
    interval: 3600,
    labels: [
      '2025-12-31 20:00',
      '2025-12-31 21:00',
      '2025-12-31 22:00',
      '2025-12-31 23:00',
      '2026-01-01 00:00',
      '2026-01-01 01:00',
      '2026-01-01 02:00',
      '2026-01-01 03:00',
    ],
  },
  {
    granularity: 'day',
    start: '2025-12-27T12:00:00+08:00',
    interval: 86400,
    labels: [
      '2025-12-27',
      '2025-12-28',
      '2025-12-29',
      '2025-12-30',
      '2025-12-31',
      '2026-01-01',
      '2026-01-02',
      '2026-01-03',
    ],
  },
  {
    granularity: 'week',
    start: '2025-11-29T12:00:00+08:00',
    interval: 604800,
    labels: [
      '2025-11-24 – 2025-11-30',
      '2025-12-01 – 2025-12-07',
      '2025-12-08 – 2025-12-14',
      '2025-12-15 – 2025-12-21',
      '2025-12-22 – 2025-12-28',
      '2025-12-29 – 2026-01-04',
      '2026-01-05 – 2026-01-11',
      '2026-01-12 – 2026-01-18',
    ],
  },
]

function unorderedUsage(start: string, interval: number): QuotaDataItem[] {
  const first = new Date(start).getTime() / 1000
  const rows = Array.from({ length: 8 }, (_, i) => ({
    created_at: first + i * interval,
    model_name: 'model-a',
    username: 'alice',
    quota: (i + 1) * 500000,
    count: i + 1,
  }))
  // Same hour, or a second hourly record within the same day/week label.
  const duplicate = {
    ...rows[0],
    created_at: first + (interval === 3600 ? 0 : 3600),
    quota: 5000000,
    count: 10,
  }
  return [
    rows[7],
    rows[2],
    duplicate,
    rows[5],
    rows[0],
    rows[6],
    rows[1],
    rows[4],
    rows[3],
  ]
}

describe.each(cases)('dashboard $granularity chart chronology', (scenario) => {
  test('orders model buckets across New Year while aggregating repeated labels', () => {
    const data = unorderedUsage(scenario.start, scenario.interval)
    const original = structuredClone(data)
    const result = processChartData(data, scenario.granularity)

    for (const key of ['spec_line', 'spec_area', 'spec_model_line'] as const) {
      const values: Array<{ Time: string; rawQuota: number; Count: number }> =
        result[key].data[0].values
      expect(values.map((row) => row.Time)).toEqual(scenario.labels)
      expect(
        values.map((row) =>
          key === 'spec_model_line' ? row.Count : row.rawQuota / 500000
        )
      ).toEqual([11, 2, 3, 4, 5, 6, 7, 8])
    }
    expect(data).toEqual(original)
  })

  test('orders user buckets across New Year while aggregating repeated labels', () => {
    const data = unorderedUsage(scenario.start, scenario.interval)
    const original = structuredClone(data)
    const result = processUserChartData(data, scenario.granularity)
    const values: Array<{ Time: string; rawQuota: number }> =
      result.spec_user_trend.data[0].values

    expect(values.map((row) => row.Time)).toEqual(scenario.labels)
    expect(values.map((row) => row.rawQuota / 500000)).toEqual([
      11, 2, 3, 4, 5, 6, 7, 8,
    ])
    expect(data).toEqual(original)
  })

  test('does not invent dates outside an unspecified query range', () => {
    const data = [unorderedUsage(scenario.start, scenario.interval)[0]]
    const result = processChartData(data, scenario.granularity)

    for (const key of ['spec_line', 'spec_area', 'spec_model_line'] as const) {
      const values: Array<{ Time: string; rawQuota: number; Count: number }> =
        result[key].data[0].values
      expect(values.map((row) => row.Time)).toEqual(scenario.labels.slice(-1))
      expect(
        values.map((row) =>
          key === 'spec_model_line' ? row.Count : row.rawQuota / 500000
        )
      ).toEqual([8])
    }
  })
})

test('tooltip formatting leaves reusable numeric input untouched on repeated opens', () => {
  const chart = processChartData(
    [
      {
        created_at: 1792454400,
        model_name: 'model-a',
        quota: 500000,
        count: 10,
      },
    ],
    'hour'
  )
  const datum = chart.spec_line.data[0].values[0]
  expect(chart.spec_area.point.visible).toBe(true)
  const content = [{ key: datum.Model, value: datum.rawQuota, datum }]
  const original = structuredClone(content)
  const first = chart.spec_line.tooltip.dimension.updateContent(content)
  const second = chart.spec_line.tooltip.dimension.updateContent(content)
  expect(content).toEqual(original)
  expect(first).toEqual(second)
  expect(first[0].value).toBe('$1.0000')
})

test('a model keeps its color when filters remove an alphabetically earlier model', () => {
  const rows = [
    { created_at: 1792454400, model_name: 'alpha', quota: 1, count: 1 },
    { created_at: 1792454400, model_name: 'beta', quota: 2, count: 2 },
  ]
  const all = processChartData(rows).spec_line.color
  const filtered = processChartData(rows.slice(1)).spec_line.color
  const colorFor = (color: typeof all, key: string) =>
    color.specified?.[key] ?? color.range[color.domain.indexOf(key)]
  expect(colorFor(all, 'beta')).toBe(colorFor(filtered, 'beta'))
})

test('common model identifiers remain distinguishable in the cost breakdown', () => {
  const names = [
    'deepseek-chat',
    'claude-sonnet-4-5',
    'gpt-4.1',
    'gemini-2.5-pro',
    'gpt-4.1-mini',
  ]
  expect(new Set(names.map((name) => dashboardSeriesColor(name))).size).toBe(
    names.length
  )
})

test('top-five model grouping preserves the complete quota and detail breakdown', () => {
  const rows = Array.from({ length: 8 }, (_, index) => ({
    created_at: 1792454400,
    model_name: `model-${index}`,
    quota: (index + 1) * 500000,
    count: index + 1,
  }))
  const result = processChartData(rows, 'hour')
  expect(result.spec_line.data[0].values).toHaveLength(6)
  expect(
    result.spec_line.data[0].values.reduce(
      (sum: number, row: { rawQuota: number }) => sum + row.rawQuota,
      0
    )
  ).toBe(18000000)
  expect(result.quotaDetails[0].items).toHaveLength(8)
  expect(result.quotaDetails[0].totalDisplay).toBe('$36.0000')
  expect(result.spec_model_line.data[0].values[0].Count).toBe(36)
})

test('user trend totals only the selected top users and remains equal to their ranking', () => {
  const rows = [
    { created_at: 1792454400, username: 'alice', quota: 1500000 },
    { created_at: 1792454400, username: 'bob', quota: 1000000 },
    { created_at: 1792454400, username: 'carol', quota: 500000 },
  ]
  const result = processUserChartData(rows, 'hour', undefined, 2)
  expect(result.ranking.map((item) => item.label)).toEqual(['alice', 'bob'])
  expect(result.details[0].total).toBe(2500000)
  expect(result.details[0].items.map((item) => item.label)).toEqual([
    'alice',
    'bob',
  ])
  expect(result.spec_user_trend.data[0].values[0].rawQuota).toBe(2500000)
})

test('a real model named Other cannot collide with the grouped remainder', () => {
  const rows = ['Other', '__dashboard_other__', 'a', 'b', 'c', 'd', 'e'].map(
    (model_name, index) => ({
      created_at: 1792454400,
      model_name,
      quota: (8 - index) * 500000,
      count: 1,
    })
  )
  const result = processChartData(rows, 'hour')
  const values = result.spec_line.data[0].values
  expect(values).toHaveLength(6)
  expect(
    values.filter((item: { Model: string }) => item.Model === 'Other')
  ).toHaveLength(1)
  expect(
    values.reduce(
      (sum: number, item: { rawQuota: number }) => sum + item.rawQuota,
      0
    )
  ).toBe(17500000)
  expect(result.quotaDetails[0].items).toHaveLength(7)
})

test.each([
  ['CNY', '¥7.0000', '¥7.00'],
  ['CUSTOM', '€2.0000', '€2.00'],
  ['TOKENS', '500,000', '500,000'],
] as const)(
  '%s uses the same currency snapshot for totals, axes, rankings and details',
  (quotaDisplayType, precise, axis) => {
    const currency: CurrencyConfig = {
      displayInCurrency: true,
      quotaDisplayType,
      quotaPerUnit: 500000,
      usdExchangeRate: 7,
      customCurrencySymbol: '€',
      customCurrencyExchangeRate: 2,
    }
    const rows = [
      {
        created_at: 1792454400,
        model_name: 'one',
        username: 'alice',
        quota: 500000,
        count: 1,
      },
    ]
    const chart = processChartData(
      rows,
      'hour',
      undefined,
      undefined,
      undefined,
      currency
    )
    const users = processUserChartData(
      rows,
      'hour',
      undefined,
      5,
      undefined,
      currency
    )
    expect(chart.quotaDetails[0].totalDisplay).toBe(precise)
    expect(chart.quotaDetails[0].items[0].display).toBe(precise)
    expect(chart.totalQuotaDisplay).toBe(axis)
    expect(chart.spec_area.axes[1].label.formatMethod(500000)).toBe(axis)
    expect(users.ranking[0].display).toBe(axis)
    expect(users.details[0].totalDisplay).toBe(precise)
  }
)
