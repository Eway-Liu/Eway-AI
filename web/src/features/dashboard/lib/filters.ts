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
import { EMPTY_DASHBOARD_FILTERS } from '../constants'
import type { DashboardFilters, ResolvedDashboardRange } from '../types'
import { resolveDashboardRange } from './time-range'

export function cleanFilters<T extends Record<string, unknown>>(
  filters: T
): Partial<T> {
  const cleaned: Partial<T> = {}
  for (const [key, value] of Object.entries(filters)) {
    if (value === undefined || value === null) continue
    if (typeof value === 'string') {
      const trimmed = value.trim()
      if (trimmed) cleaned[key as keyof T] = trimmed as T[keyof T]
      continue
    }
    cleaned[key as keyof T] = value as T[keyof T]
  }
  return cleaned
}

export function buildDefaultDashboardFilters(): DashboardFilters {
  const range = resolveDashboardRange({ mode: 'preset', preset: 'today' })
  return {
    ...EMPTY_DASHBOARD_FILTERS,
    range: { mode: 'preset', preset: 'today' },
    start_timestamp: new Date(range.start_timestamp * 1000),
    end_timestamp: new Date(range.end_timestamp * 1000),
  }
}

export function buildQueryParams(
  range: Pick<
    ResolvedDashboardRange,
    'start_timestamp' | 'end_timestamp' | 'queried_at'
  >,
  filters?: DashboardFilters
) {
  return {
    start_timestamp: range.start_timestamp,
    end_timestamp: Math.max(
      range.start_timestamp,
      Math.min(range.end_timestamp, range.queried_at)
    ),
    default_time: filters?.time_granularity ?? 'hour',
    ...(filters?.username?.trim() && { username: filters.username.trim() }),
  }
}
