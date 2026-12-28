import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it } from 'vitest'

import { ChannelPerformancePanel } from '..'
import type { ChannelPerformance, ChannelPerformanceItem } from '../api'

function item(
  overrides: Partial<ChannelPerformanceItem>
): ChannelPerformanceItem {
  return {
    channel_id: 1,
    channel_name: 'Alpha',
    priority: 0,
    model: 'model-a',
    request_count: 75,
    success_count: 75,
    success_rate: 100,
    avg_ttft_ms: 1250,
    avg_tps: 42.5,
    cache_rate: 61.25,
    state: 'normal',
    cost_seconds: 12.34,
    in_flight: 2,
    series: [],
    ...overrides,
  }
}

function renderPanel(items: ChannelPerformanceItem[]) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  client.setQueryData<ChannelPerformance>(['channel-performance'], {
    window_end: 1_700_000_000,
    routing_mode: 'off',
    items,
  })
  render(
    <QueryClientProvider client={client}>
      <ChannelPerformancePanel />
    </QueryClientProvider>
  )
}

afterEach(cleanup)

const items = [
  item({ channel_id: 2, channel_name: 'Beta', priority: -1 }),
  item({
    channel_id: 3,
    channel_name: 'Gamma',
    request_count: 25,
    state: 'open',
    cost_seconds: null,
    cache_rate: null,
  }),
  item({ channel_id: 2, channel_name: 'Beta', model: 'model-b' }),
]

it('compares the channels of one model with their traffic share and state', () => {
  renderPanel(items)
  const section = screen.getByRole('region', { name: 'model-a' })
  const text = section.textContent ?? ''
  expect(text.indexOf('Gamma')).toBeLessThan(text.indexOf('Beta'))
  expect(within(section).getByText('(75%)')).toBeVisible()
  expect(within(section).getByText('(25%)')).toBeVisible()
  expect(within(section).getByText('Circuit open')).toBeVisible()
  expect(within(section).getAllByTitle('Effective time')[0]).toHaveTextContent('—')
  expect(within(section).getAllByTitle('Effective time')[1]).toHaveTextContent('12.3s')
})

it('finds one channel across models and keeps its share of the whole model', async () => {
  renderPanel(items)
  await userEvent.type(screen.getByRole('searchbox'), 'gamma')
  expect(screen.queryByText('Beta')).not.toBeInTheDocument()
  expect(screen.getByText('(25%)')).toBeVisible()
  await userEvent.clear(screen.getByRole('searchbox'))
  await userEvent.type(screen.getByRole('searchbox'), 'model-a')
  expect(screen.getAllByRole('region')).toHaveLength(1)
  expect(screen.getByText('Beta')).toBeVisible()
  await userEvent.type(screen.getByRole('searchbox'), 'zzz')
  expect(screen.getByText('No results found')).toBeVisible()
})
