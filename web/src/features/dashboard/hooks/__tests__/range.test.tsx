import { act, renderHook } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'

import type { DashboardFilters } from '../../types'
import { useDashboardRange } from '../use-dashboard-range'

afterEach(() => vi.useRealTimers())
test('changing only granularity keeps a rolling range fixed until explicit refresh', () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-10-16T12:00:00+08:00'))
  const filters: DashboardFilters = {
    range: { mode: 'preset', preset: 'last24h' },
    time_granularity: 'hour',
  }
  const { result, rerender } = renderHook(
    ({ filters }) => useDashboardRange(filters),
    {
      initialProps: { filters },
    }
  )
  const original = result.current.range
  vi.setSystemTime(new Date('2026-10-16T13:00:00+08:00'))
  rerender({ filters: { ...filters, time_granularity: 'day' } })
  expect(result.current.range.start_timestamp).toBe(original.start_timestamp)
  expect(result.current.range.end_timestamp).toBe(original.end_timestamp)
  expect(result.current.range.queried_at).toBe(original.queried_at + 3600)
  act(() => result.current.refresh())
  expect(result.current.range.end_timestamp).toBe(original.end_timestamp + 3600)
})
test('a mounted today view moves to the next Beijing day at midnight', () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-31T23:59:55+08:00'))
  const filters: DashboardFilters = {
    range: { mode: 'preset', preset: 'today' },
  }
  const { result } = renderHook(() => useDashboardRange(filters))
  act(() => vi.advanceTimersByTime(5100))
  expect(result.current.range.start_timestamp).toBe(
    Date.parse('2027-01-01T00:00:00+08:00') / 1000
  )
})

test('focus refreshes at most once every five minutes while manual refresh remains immediate', () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-10-16T12:00:00+08:00'))
  const filters: DashboardFilters = {
    range: { mode: 'preset', preset: 'last24h' },
  }
  const { result } = renderHook(() => useDashboardRange(filters))
  const initialRevision = result.current.range.refresh_id

  act(() => window.dispatchEvent(new Event('focus')))
  expect(result.current.range.refresh_id).toBe(initialRevision)

  act(() => vi.advanceTimersByTime(5 * 60 * 1000))
  act(() => window.dispatchEvent(new Event('focus')))
  expect(result.current.range.refresh_id).toBe(initialRevision + 1)

  act(() => window.dispatchEvent(new Event('focus')))
  expect(result.current.range.refresh_id).toBe(initialRevision + 1)

  act(() => result.current.refresh())
  expect(result.current.range.refresh_id).toBe(initialRevision + 2)
})
