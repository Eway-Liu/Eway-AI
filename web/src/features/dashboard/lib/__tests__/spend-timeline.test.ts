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
import { describe, expect, it } from 'vitest'

import type { QuotaDataItem } from '../../types'
import {
  buildSpendTimeline,
  getSpendBucketSeconds,
  OTHER_SERIES_KEY,
} from '../spend-timeline'

const HOUR = 3600
const DAY = 24 * HOUR
// 2026-10-16 00:00 Beijing time, a whole hour.
const start = 1792080000

function row(model: string, offset: number, quota: number, count = 1) {
  return {
    model_name: model,
    created_at: start + offset,
    quota,
    count,
  } as QuotaDataItem
}

describe('spend column width', () => {
  it('uses hours up to two days, four hours up to eight days, then days', () => {
    expect(getSpendBucketSeconds(DAY)).toBe(HOUR)
    expect(getSpendBucketSeconds(7 * DAY)).toBe(4 * HOUR)
    expect(getSpendBucketSeconds(29 * DAY)).toBe(DAY)
  })
})

describe('buildSpendTimeline', () => {
  it('stacks each hour by model and keeps idle hours empty', () => {
    const timeline = buildSpendTimeline(
      [row('a', 10, 100), row('b', 20, 50), row('a', 2 * HOUR + 5, 30)],
      start,
      start + DAY
    )

    expect(timeline.buckets).toHaveLength(24)
    expect(timeline.buckets[0].bySeries).toEqual({ a: 100, b: 50 })
    expect(timeline.buckets[1].quota).toBe(0)
    expect(timeline.buckets[2].bySeries).toEqual({ a: 30 })
  })

  it('starts a rolling range on the hour so columns line up with the clock', () => {
    const timeline = buildSpendTimeline([], start + 1800, start + 1800 + DAY)

    expect(timeline.buckets[0].start).toBe(start)
    expect(timeline.buckets).toHaveLength(25)
  })

  it('ranks models by spend and folds the tail beyond five into other', () => {
    const models = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7']
    const timeline = buildSpendTimeline(
      models.map((model, index) => row(model, 0, 700 - index * 100)),
      start,
      start + DAY
    )

    expect(timeline.series.map((series) => series.key)).toEqual([
      'm1',
      'm2',
      'm3',
      'm4',
      'm5',
      OTHER_SERIES_KEY,
    ])
    expect(timeline.series[5]).toMatchObject({
      quota: 300,
      members: ['m6', 'm7'],
    })
    expect(timeline.buckets[0].bySeries[OTHER_SERIES_KEY]).toBe(300)
  })

  it('names a sixth model instead of folding it alone into other', () => {
    const timeline = buildSpendTimeline(
      ['m1', 'm2', 'm3', 'm4', 'm5', 'm6'].map((model) => row(model, 0, 10)),
      start,
      start + DAY
    )

    expect(timeline.series).toHaveLength(6)
    expect(
      timeline.series.some((series) => series.key === OTHER_SERIES_KEY)
    ).toBe(false)
  })

  it('reports each model share of spend and the daily pace of the range', () => {
    const timeline = buildSpendTimeline(
      [row('a', 0, 300, 2), row('b', DAY, 100, 5)],
      start,
      start + 2 * DAY
    )

    expect(timeline.series.map((series) => series.share)).toEqual([75, 25])
    expect(timeline.totals).toMatchObject({ quota: 400, count: 7 })
    expect(timeline.dailyQuota).toBe(200)
  })

  it('treats a range under an hour as a full hour when estimating pace', () => {
    const timeline = buildSpendTimeline([row('a', 0, 10)], start, start + 60)

    expect(timeline.dailyQuota).toBe(240)
  })

  it('stacks by user and keeps every user in the ranking when grouping by username', () => {
    const users = ['u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7']
    const timeline = buildSpendTimeline(
      users.map(
        (username, index) =>
          ({
            username,
            created_at: start,
            quota: 70 - index,
            count: 1,
          }) as QuotaDataItem
      ),
      start,
      start + DAY,
      { groupBy: 'username' }
    )

    expect(timeline.groups.map((group) => group.name)).toEqual(users)
    expect(timeline.groups[6].seriesKey).toBe(OTHER_SERIES_KEY)
    expect(timeline.buckets[0].bySeries.u1).toBe(70)
  })

  it('marks columns after the cutoff as future and paces only the elapsed time', () => {
    const timeline = buildSpendTimeline(
      [row('a', 0, 120)],
      start,
      start + DAY,
      {
        cutoff: start + 6 * HOUR,
      }
    )

    expect(timeline.buckets.filter((bucket) => bucket.future)).toHaveLength(18)
    expect(timeline.dailyQuota).toBe(480)
  })

  it('totals cache reads and cache writes separately', () => {
    const timeline = buildSpendTimeline(
      [
        {
          model_name: 'a',
          created_at: start,
          quota: 10,
          count: 1,
          cache_read_tokens: 300,
          cache_creation_tokens: 40,
        } as QuotaDataItem,
      ],
      start,
      start + DAY
    )

    expect(timeline.totals.cacheRead).toBe(300)
    expect(timeline.totals.cacheWrite).toBe(40)
  })
})
