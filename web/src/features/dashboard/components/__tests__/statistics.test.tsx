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
  expect(screen.getAllByText('--')).toHaveLength(6)
})

test('model statistics show input and output tokens as separate cards', () => {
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
            count: 3,
            token_used: 1500,
            prompt_tokens: 1200,
            completion_tokens: 300,
            cache_read_tokens: 40,
            cache_creation_tokens: 5,
            quota: 500000,
          },
        ],
      }}
    />
  )
  const valueIn = (name: string) =>
    within(screen.getByRole('group', { name })).getByText(/\d/)
  expect(valueIn('Call count')).toHaveTextContent('3')
  expect(valueIn('Input Tokens')).toHaveTextContent('1,200')
  expect(valueIn('Output Tokens')).toHaveTextContent('300')
  expect(valueIn('Cache Read')).toHaveTextContent('40')
  expect(valueIn('Cache Write')).toHaveTextContent('5')
  expect(
    screen.queryByRole('group', { name: 'Period average RPM' })
  ).not.toBeInTheDocument()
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
