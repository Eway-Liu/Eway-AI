import { afterEach, expect, it, vi } from 'vitest'

import { buildApiParams, getDefaultTimeRange } from '../utils'

afterEach(() => vi.useRealTimers())

it.each([
  new Date(2026, 9, 20, 18, 54, 59),
  new Date(2026, 9, 20, 0, 0, 0),
  new Date(2026, 11, 31, 23, 59, 59),
])('defaults the log list to the complete calendar day at %s', (now) => {
  vi.useFakeTimers()
  vi.setSystemTime(now)
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)

  expect(getDefaultTimeRange()).toEqual({
    start,
    end,
  })
  expect(
    buildApiParams({ page: 1, pageSize: 20, searchParams: {}, isAdmin: true })
  ).toMatchObject({
    start_timestamp: start.getTime() / 1000,
    end_timestamp: end.getTime() / 1000,
  })
})

it('preserves an explicitly selected range instead of replacing it with today', () => {
  const start = new Date(2026, 9, 18, 9, 30)
  const end = new Date(2026, 9, 19, 17, 45)
  expect(
    buildApiParams({
      page: 1,
      pageSize: 20,
      searchParams: { startTime: start.getTime(), endTime: end.getTime() },
      isAdmin: false,
    })
  ).toMatchObject({
    start_timestamp: start.getTime() / 1000,
    end_timestamp: end.getTime() / 1000,
  })
})
