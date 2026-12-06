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
import type { QuotaDataItem } from '../types'

export const RUNWAY_HOURS = 24
export const RUNWAY_HORIZON_DAYS = 30
export const RUNWAY_CAUTION_DAYS = 3

export type RunwayHealth = 'healthy' | 'caution' | 'critical'

export interface HourlySpend {
  /** Bucket start, unix seconds. */
  start: number
  quota: number
  requests: number
}

/**
 * Spreads consumption records over equal buckets between start and end
 * (unix seconds). Records outside the range are clamped to the edge bucket.
 */
export function bucketHourlySpend(
  items: QuotaDataItem[],
  start: number,
  end: number,
  bucketCount: number = RUNWAY_HOURS
): HourlySpend[] {
  const span = Math.max(end - start, 0)
  const buckets: HourlySpend[] = Array.from(
    { length: bucketCount },
    (_, index) => ({
      start: start + Math.floor((span * index) / bucketCount),
      quota: 0,
      requests: 0,
    })
  )

  for (const item of items) {
    const timestamp = Number(item.created_at) || start
    const ratio = span > 0 ? (timestamp - start) / span : 0
    const index = Math.min(
      bucketCount - 1,
      Math.max(0, Math.floor(ratio * bucketCount))
    )
    buckets[index].quota += Number(item.quota) || 0
    buckets[index].requests += Number(item.count) || 0
  }

  return buckets
}

/** Days the balance lasts at the given daily spend, or null when unknown. */
export function getRunwayDays(
  remainQuota: number,
  dailyUsage: number
): number | null {
  if (remainQuota <= 0 || dailyUsage <= 0) return null
  const days = remainQuota / dailyUsage
  return Number.isFinite(days) ? days : null
}

export function getRunwayHealth(
  remainQuota: number,
  dailyUsage: number
): RunwayHealth {
  if (remainQuota <= 0) return 'critical'
  const days = getRunwayDays(remainQuota, dailyUsage)
  if (days !== null && days < RUNWAY_CAUTION_DAYS) return 'caution'
  return 'healthy'
}
