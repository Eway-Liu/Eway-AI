import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { AxiosHeaders } from 'axios'
import type { ReactNode } from 'react'
import { afterEach, expect, test, vi } from 'vitest'

import { api } from '@/lib/api'

import { resolveDashboardRange } from '../../lib/time-range'
import { useDashboardStatistics } from '../use-dashboard-data'

let client: QueryClient
function wrapper(props: { children: ReactNode }) {
  return (
    <QueryClientProvider client={client}>{props.children}</QueryClientProvider>
  )
}
afterEach(() => client?.clear())

test('an older rolling request cannot replace a newer calendar range snapshot', async () => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  let finishOldRequest: () => void = () => {}
  const oldRequest = new Promise<void>((resolve) => {
    finishOldRequest = resolve
  })
  const oldRows = [{ created_at: 1792040400, quota: 10_300_000 }]
  const newRows = [{ created_at: 1792040400, quota: 11_650_000 }]
  const get = vi
    .spyOn(api, 'get')
    .mockImplementationOnce(async () => {
      await oldRequest
      return {
        data: { success: true, data: oldRows },
        status: 200,
        statusText: 'OK',
        headers: {},
        config: { headers: new AxiosHeaders() },
      }
    })
    .mockResolvedValueOnce({ data: { success: true, data: newRows } })
  const now = new Date('2026-10-16T12:00:00+08:00')
  const oldRange = resolveDashboardRange(
    { mode: 'preset', preset: 'last24h' },
    now
  )
  const newRange = resolveDashboardRange(
    { mode: 'preset', preset: 'last7days' },
    now
  )
  const { result, rerender } = renderHook(
    ({ range }) => useDashboardStatistics({}, range, true),
    {
      initialProps: { range: oldRange },
      wrapper,
    }
  )
  await waitFor(() => expect(get).toHaveBeenCalledTimes(1))
  rerender({ range: newRange })
  await waitFor(() =>
    expect(result.current.data).toEqual({ data: newRows, range: newRange })
  )
  await act(async () => {
    finishOldRequest()
    await oldRequest
  })
  expect(result.current.data).toEqual({ data: newRows, range: newRange })
})

test('a business failure is an error and retry returns data with the same requested bounds', async () => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  vi.spyOn(api, 'get')
    .mockResolvedValueOnce({ data: { success: false, message: 'offline' } })
    .mockResolvedValueOnce({ data: { success: true, data: [] } })
  const range = resolveDashboardRange({ mode: 'preset', preset: 'today' })
  const { result } = renderHook(
    () => useDashboardStatistics({}, range, false),
    { wrapper }
  )
  await waitFor(() => expect(result.current.isError).toBe(true))
  expect(result.current.data).toBeUndefined()
  await act(async () => {
    await result.current.refetch()
  })
  await waitFor(() => expect(result.current.data).toEqual({ data: [], range }))
})
