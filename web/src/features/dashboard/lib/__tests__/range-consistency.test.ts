import { describe, expect, test } from 'vitest'

import type { DashboardRangeSelection, QuotaDataItem } from '../../types'
import { processChartData } from '../charts'
import { resolveDashboardRange } from '../time-range'

const now = new Date('2026-10-16T12:00:00+08:00')
const rows: QuotaDataItem[] = [
  {
    created_at: Date.parse('2026-10-15T09:00:00+08:00') / 1000,
    model_name: 'model-a',
    quota: 1_350_000,
    count: 1,
  },
  {
    created_at: Date.parse('2026-10-15T14:00:00+08:00') / 1000,
    model_name: 'model-b',
    quota: 10_300_000,
    count: 1,
  },
  {
    created_at: Date.parse('2026-10-12T09:00:00+08:00') / 1000,
    model_name: 'older-model',
    quota: 50_000_000,
    count: 10,
  },
]
function chartFor(selection: DashboardRangeSelection) {
  const range = resolveDashboardRange(selection, now)
  const data = rows.filter(
    (row) =>
      row.created_at >= range.start_timestamp &&
      row.created_at < range.end_timestamp
  )
  return {
    chart: processChartData(data, 'day', undefined, undefined, range),
    data,
    range,
  }
}

describe('consumption date and tooltip consistency', () => {
  test.each(['yesterday', 'last7days', 'last14days', 'last29days'] as const)(
    '%s shows the same complete October 15 amount in both charts',
    (preset) => {
      const { chart, data } = chartFor({ mode: 'preset', preset })
      for (const key of ['spec_line', 'spec_area'] as const) {
        const values = chart[key].data[0].values
        const day = values.filter(
          (row: { Time: string }) => row.Time === '2026-10-15'
        )
        expect(
          day.reduce(
            (sum: number, row: { rawQuota: number }) => sum + row.rawQuota,
            0
          )
        ).toBe(11_650_000)
        const content = day.map(
          (datum: { Model: string; rawQuota: number }) => ({
            key: datum.Model,
            value: datum.rawQuota,
            datum,
          })
        )
        expect(
          chart[key].tooltip.dimension.updateContent(content)[0]
        ).toMatchObject({
          key: 'Total:',
          value: '$23.3000',
        })
        expect(
          values.reduce(
            (sum: number, row: { rawQuota: number }) => sum + row.rawQuota,
            0
          )
        ).toBe(data.reduce((sum, row) => sum + (row.quota ?? 0), 0))
      }
    }
  )

  test('last24h labels yesterday as a partial period and uses a period total', () => {
    const { chart } = chartFor({ mode: 'preset', preset: 'last24h' })
    const spec = chart.spec_line
    const day = spec.data[0].values.filter(
      (row: { Time: string }) => row.Time === '2026-10-15'
    )
    const content = day.map((datum: { Model: string; rawQuota: number }) => ({
      key: datum.Model,
      value: datum.rawQuota,
      datum,
    }))
    expect(spec.tooltip.dimension.updateContent(content)[0]).toMatchObject({
      key: 'Period total',
      value: '$20.6000',
    })
    expect(spec.tooltip.dimension.title.value(day[0])).toContain(
      'Partial period'
    )
    expect(spec.tooltip.dimension.title.value(day[0])).toContain('12:00:00')
  })

  test('a sparse seven-day query retains all seven days without extending outside its bounds', () => {
    const { chart } = chartFor({ mode: 'preset', preset: 'last7days' })
    const times = [
      ...new Set(
        chart.spec_line.data[0].values.map((row: { Time: string }) => row.Time)
      ),
    ]
    expect(times).toEqual([
      '2026-10-10',
      '2026-10-11',
      '2026-10-12',
      '2026-10-13',
      '2026-10-14',
      '2026-10-15',
      '2026-10-16',
    ])
  })

  test('an empty successful date query still has its exact date bucket and zero total', () => {
    const range = resolveDashboardRange(
      { mode: 'preset', preset: 'today' },
      now
    )
    const chart = processChartData([], 'day', undefined, undefined, range)
    expect(chart.spec_line.data[0].values).toEqual([
      expect.objectContaining({ Time: '2026-10-16', rawQuota: 0 }),
    ])
  })
})
