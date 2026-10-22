import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'

import { ThemeProvider } from '@/context/theme-provider'
import { api } from '@/lib/api'

import { resolveDashboardRange } from '../../lib/time-range'
import { LogStatCards } from '../models/log-stat-cards'
import { UserCharts } from '../users/user-charts'

vi.mock('@visactor/react-vchart', () => ({ VChart: () => null }))
vi.mock('@visactor/vchart', () => ({
  ThemeManager: { setCurrentTheme: () => {} },
}))

let client: QueryClient
afterEach(() => client?.clear())

test('model statistics display unavailable instead of zero when the query fails', () => {
  render(<LogStatCards error />)
  expect(screen.getAllByText('--')).toHaveLength(7)
})

test('today average rates use elapsed hours instead of counting future hours', () => {
  const range = resolveDashboardRange(
    { mode: 'preset', preset: 'today' },
    new Date('2026-10-16T12:00:00+08:00')
  )
  render(
    <LogStatCards
      result={{
        range,
        data: [
          {
            created_at: range.start_timestamp,
            count: 720,
            token_used: 1440,
            quota: 500000,
          },
        ],
      }}
    />
  )
  expect(
    within(screen.getByRole('group', { name: 'Period average RPM' })).getByText(
      '1'
    )
  ).toHaveClass('metric-value')
  expect(
    within(screen.getByRole('group', { name: 'Period average TPM' })).getByText(
      '2'
    )
  ).toBeVisible()
})

test('user charts display unavailable when the statistics request fails', async () => {
  vi.spyOn(api, 'get').mockRejectedValue(new Error('offline'))
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <ThemeProvider>
        <UserCharts
          filters={{
            timeGranularity: 'hour',
            range: { mode: 'preset', preset: 'today' },
            topUserLimit: 5,
          }}
          onFiltersChange={() => {}}
        />
      </ThemeProvider>
    </QueryClientProvider>
  )
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Statistics unavailable'
  )
})
