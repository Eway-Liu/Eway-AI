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
import { bucketHourlySpend, getRunwayDays, getRunwayHealth } from '../runway'

const start = 1_000_000
const end = start + 24 * 3600

function item(createdAt: number, quota: number, count = 1): QuotaDataItem {
  return { created_at: createdAt, quota, count } as QuotaDataItem
}

describe('bucketHourlySpend', () => {
  it('sums records into the hour they fall in and keeps empty hours at zero', () => {
    const buckets = bucketHourlySpend(
      [item(start + 60, 100, 2), item(start + 1800, 50), item(end - 1, 7)],
      start,
      end
    )

    expect(buckets).toHaveLength(24)
    expect(buckets[0]).toEqual({ start, quota: 150, requests: 3 })
    expect(buckets[1].quota).toBe(0)
    expect(buckets[23]).toEqual({
      start: start + 23 * 3600,
      quota: 7,
      requests: 1,
    })
  })

  it('clamps records outside the range into the edge buckets', () => {
    const buckets = bucketHourlySpend(
      [item(start - 500, 3), item(end + 500, 4)],
      start,
      end
    )

    expect(buckets[0].quota).toBe(3)
    expect(buckets[23].quota).toBe(4)
  })
})

describe('runway health', () => {
  it('returns no runway when there is no recent usage', () => {
    expect(getRunwayDays(500, 0)).toBeNull()
    expect(getRunwayHealth(500, 0)).toBe('healthy')
  })

  it('marks under three days of balance as caution', () => {
    expect(getRunwayDays(250, 100)).toBe(2.5)
    expect(getRunwayHealth(250, 100)).toBe('caution')
  })

  it('marks an empty balance as critical even without usage', () => {
    expect(getRunwayDays(0, 100)).toBeNull()
    expect(getRunwayHealth(0, 0)).toBe('critical')
  })
})
