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

const HOUR = 3600
const DAY = 24 * HOUR

/** Groups beyond this many (ranked by spend) are folded into one "other" series. */
export const MAX_NAMED_SERIES = 5
export const OTHER_SERIES_KEY = '__other__'

export interface SpendGroup {
  /** Model name or username. */
  name: string
  quota: number
  count: number
  promptTokens: number
  completionTokens: number
  /** Percent of the range's spend, 0–100. */
  share: number
  /** The chart series this group is drawn in. */
  seriesKey: string
}

export interface SpendSeries {
  /** Group name, or OTHER_SERIES_KEY for the folded tail. */
  key: string
  quota: number
  count: number
  /** Percent of the range's spend, 0–100. */
  share: number
  /** Groups folded into this series; only set for OTHER_SERIES_KEY. */
  members?: string[]
}

export interface SpendBucket {
  /** Bucket start and end, unix seconds. */
  start: number
  end: number
  quota: number
  count: number
  /** True when the bucket starts after the data cutoff (later today). */
  future: boolean
  /** Spend per series key. */
  bySeries: Record<string, number>
}

export interface SpendTimeline {
  bucketSeconds: number
  buckets: SpendBucket[]
  /** Chart series, the named groups then "other". */
  series: SpendSeries[]
  /** Every group ranked by spend, none folded. */
  groups: SpendGroup[]
  totals: {
    quota: number
    count: number
    promptTokens: number
    completionTokens: number
    cacheRead: number
    cacheWrite: number
  }
  /** Spend per day at the range's average pace up to the cutoff. */
  dailyQuota: number
}

export interface SpendTimelineOptions {
  /** Field the columns are stacked by. Default model_name. */
  groupBy?: 'model_name' | 'username'
  /** Data stops here (usually now); later columns are marked future. */
  cutoff?: number
  maxNamedSeries?: number
}

/**
 * Column width for a range: hourly up to two days, four hours up to eight
 * days, then daily. Keeps every preset between roughly 24 and 48 columns.
 */
export function getSpendBucketSeconds(spanSeconds: number): number {
  if (spanSeconds <= 2 * DAY) return HOUR
  if (spanSeconds <= 8 * DAY) return 4 * HOUR
  return DAY
}

/**
 * Spreads consumption records over equal columns from the hour containing
 * start up to end (unix seconds) and stacks each column by model or user.
 * Records outside the range are clamped to the edge column.
 */
export function buildSpendTimeline(
  items: QuotaDataItem[],
  start: number,
  end: number,
  options: SpendTimelineOptions = {}
): SpendTimeline {
  const groupBy = options.groupBy ?? 'model_name'
  const maxNamed = options.maxNamedSeries ?? MAX_NAMED_SERIES
  const cutoff = Math.min(options.cutoff ?? end, end)
  const span = Math.max(end - start, 0)
  const bucketSeconds = getSpendBucketSeconds(span)
  // Columns sit on whole hours so a rolling range still reads 14:00, 15:00.
  const firstStart = start - (start % HOUR)
  const bucketCount = Math.max(1, Math.ceil((end - firstStart) / bucketSeconds))
  const nameOf = (item: QuotaDataItem) => item[groupBy] || '-'

  const groupTotals = new Map<
    string,
    Omit<SpendGroup, 'name' | 'share' | 'seriesKey'>
  >()
  const totals = {
    quota: 0,
    count: 0,
    promptTokens: 0,
    completionTokens: 0,
    cacheRead: 0,
    cacheWrite: 0,
  }
  for (const item of items) {
    const quota = Number(item.quota) || 0
    const count = Number(item.count) || 0
    const promptTokens = Number(item.prompt_tokens) || 0
    const completionTokens = Number(item.completion_tokens) || 0
    const entry = groupTotals.get(nameOf(item)) ?? {
      quota: 0,
      count: 0,
      promptTokens: 0,
      completionTokens: 0,
    }
    entry.quota += quota
    entry.count += count
    entry.promptTokens += promptTokens
    entry.completionTokens += completionTokens
    groupTotals.set(nameOf(item), entry)
    totals.quota += quota
    totals.count += count
    totals.promptTokens += promptTokens
    totals.completionTokens += completionTokens
    totals.cacheRead += Math.max(0, Number(item.cache_read_tokens) || 0)
    totals.cacheWrite += Math.max(0, Number(item.cache_creation_tokens) || 0)
  }

  const share = (quota: number) =>
    totals.quota > 0 ? (quota / totals.quota) * 100 : 0
  const ranked = [...groupTotals].sort(
    (a, b) => b[1].quota - a[1].quota || b[1].count - a[1].count
  )
  // Folding a single group into "other" hides its name for nothing.
  const namedCount = ranked.length <= maxNamed + 1 ? ranked.length : maxNamed
  const groups: SpendGroup[] = ranked.map(([name, value], index) => ({
    name,
    ...value,
    share: share(value.quota),
    seriesKey: index < namedCount ? name : OTHER_SERIES_KEY,
  }))
  const seriesOf = new Map(groups.map((group) => [group.name, group.seriesKey]))

  const series: SpendSeries[] = groups.slice(0, namedCount).map((group) => ({
    key: group.name,
    quota: group.quota,
    count: group.count,
    share: group.share,
  }))
  const folded = groups.slice(namedCount)
  if (folded.length > 0) {
    const quota = folded.reduce((sum, group) => sum + group.quota, 0)
    series.push({
      key: OTHER_SERIES_KEY,
      quota,
      count: folded.reduce((sum, group) => sum + group.count, 0),
      share: share(quota),
      members: folded.map((group) => group.name),
    })
  }

  const buckets: SpendBucket[] = Array.from(
    { length: bucketCount },
    (_, index) => {
      const bucketStart = firstStart + index * bucketSeconds
      return {
        start: bucketStart,
        end: Math.min(end, bucketStart + bucketSeconds),
        quota: 0,
        count: 0,
        future: bucketStart >= cutoff,
        bySeries: {},
      }
    }
  )
  for (const item of items) {
    const timestamp = Number(item.created_at) || start
    const index = Math.min(
      bucketCount - 1,
      Math.max(0, Math.floor((timestamp - firstStart) / bucketSeconds))
    )
    const bucket = buckets[index]
    const quota = Number(item.quota) || 0
    const key = seriesOf.get(nameOf(item)) ?? OTHER_SERIES_KEY
    bucket.quota += quota
    bucket.count += Number(item.count) || 0
    bucket.bySeries[key] = (bucket.bySeries[key] ?? 0) + quota
  }

  // A stretch shorter than an hour would make one call look like a huge pace.
  const elapsed = Math.max(cutoff - start, 0)
  const dailyQuota =
    elapsed > 0 ? (totals.quota / Math.max(elapsed, HOUR)) * DAY : 0

  return { bucketSeconds, buckets, series, groups, totals, dailyQuota }
}
