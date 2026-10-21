import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import {
  resolveDashboardFiltersRange,
  resolveDashboardRange,
} from '../lib/time-range'
import type { DashboardFilters } from '../types'

export function useDashboardRange(filters: DashboardFilters, scope = '') {
  const [revision, setRevision] = useState(0)
  const lastQueryAt = useRef(Date.now())
  const refresh = useCallback(() => setRevision((value) => value + 1), [])
  const selection = filters.range
  const start = selection ? undefined : filters.start_timestamp
  const end = selection ? undefined : filters.end_timestamp
  const range = useMemo(
    () => ({
      ...resolveDashboardFiltersRange({
        range: selection,
        start_timestamp: start,
        end_timestamp: end,
      }),
      refresh_id: revision,
    }),
    [selection, start, end, revision]
  )
  // Each request scope captures a fresh cutoff while preserving selected bounds.
  const snapshot = useMemo(
    () => ({
      ...range,
      request_scope: [filters.time_granularity, filters.username, scope].join(
        ':'
      ),
      queried_at: Math.floor(Date.now() / 1000),
    }),
    [range, filters.time_granularity, filters.username, scope]
  )
  useEffect(() => {
    lastQueryAt.current = Date.now()
    const tomorrow =
      resolveDashboardRange({ mode: 'preset', preset: 'today' }).end_timestamp *
      1000
    const timer = window.setTimeout(
      refresh,
      Math.max(1000, tomorrow - Date.now() + 25)
    )
    const handleFocus = () => {
      if (
        document.visibilityState === 'visible' &&
        Date.now() - lastQueryAt.current >= 5 * 60 * 1000
      ) {
        refresh()
      }
    }
    window.addEventListener('focus', handleFocus)
    window.addEventListener('online', refresh)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('focus', handleFocus)
      window.removeEventListener('online', refresh)
    }
  }, [snapshot, refresh])
  return { range: snapshot, refresh }
}
