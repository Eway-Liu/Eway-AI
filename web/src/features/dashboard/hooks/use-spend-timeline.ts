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
import { keepPreviousData, useQuery } from '@tanstack/react-query'

import { requireServerSuccess } from '@/lib/server-error-message'

import { getUserQuotaDataByUsers, getUserQuotaDates } from '../api'
import { buildQueryParams } from '../lib/filters'
import { buildSpendTimeline, type SpendTimeline } from '../lib/spend-timeline'
import { resolveDashboardRange } from '../lib/time-range'
import type { DashboardRangeSelection } from '../types'

/** Whose spend: the viewer's, every user's by model, or every user's by user. */
export type SpendSource = 'self' | 'site' | 'users'

export interface SpendWindow {
  timeline: SpendTimeline
  /** Axis bounds and data cutoff, unix seconds. */
  start: number
  end: number
  cutoff: number
}

/**
 * Whether the chart runs to the end of the chosen period (today, yesterday,
 * a custom range) or stops at now (rolling ranges).
 */
export function spansWholePeriod(selection: DashboardRangeSelection) {
  return (
    selection.mode === 'custom' ||
    selection.preset === 'today' ||
    selection.preset === 'yesterday'
  )
}

export function useSpendTimeline(props: {
  source: SpendSource
  selection: DashboardRangeSelection
  userId?: number
}) {
  const selectionKey =
    props.selection.mode === 'preset'
      ? props.selection.preset
      : `${props.selection.start.getTime()}-${props.selection.end.getTime()}`

  return useQuery({
    queryKey: ['dashboard', 'spend', props.source, selectionKey, props.userId],
    queryFn: async (): Promise<SpendWindow> => {
      const range = resolveDashboardRange(props.selection, new Date(Date.now()))
      const cutoff = range.queried_at
      const end = spansWholePeriod(props.selection)
        ? range.end_timestamp
        : Math.min(range.end_timestamp, cutoff)
      const params = buildQueryParams(range, { time_granularity: 'hour' })
      let data: Awaited<ReturnType<typeof getUserQuotaDates>>['data'] = []
      if (params.end_timestamp > params.start_timestamp) {
        const response =
          props.source === 'users'
            ? await getUserQuotaDataByUsers(params)
            : await getUserQuotaDates(params, props.source === 'site')
        data = requireServerSuccess(response).data ?? []
      }
      return {
        timeline: buildSpendTimeline(data, range.start_timestamp, end, {
          groupBy: props.source === 'users' ? 'username' : 'model_name',
          cutoff,
        }),
        start: range.start_timestamp,
        end,
        cutoff,
      }
    },
    placeholderData: keepPreviousData,
    staleTime: 60 * 1000,
  })
}
