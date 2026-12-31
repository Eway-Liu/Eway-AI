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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { OverviewDashboard } from '../overview-dashboard'

// jsdom has no Web Animations API; the Base UI scroll area reads it in a timer.
Object.defineProperty(Element.prototype, 'getAnimations', {
  configurable: true,
  value: () => [],
})

let client: QueryClient
let uptimeGroups: unknown[]
let spendRows: unknown[]

beforeEach(() => {
  useSystemConfigStore.setState(useSystemConfigStore.getInitialState(), true)
  useAuthStore.getState().auth.setUser({
    id: 1,
    username: 'dashboard-user',
    role: 1,
    quota: 1000000,
    used_quota: 1000,
    request_count: 1,
  })
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  uptimeGroups = []
  spendRows = []
  vi.spyOn(api, 'get').mockImplementation(async (url) => {
    switch (url) {
      case '/api/status':
        return {
          data: {
            data: {
              api_info_enabled: false,
              announcements_enabled: false,
              faq_enabled: false,
              uptime_kuma_enabled: true,
            },
          },
        }
      case '/api/subscription/self':
        return {
          data: {
            success: true,
            data: {
              billing_preference: 'subscription_first',
              subscriptions: [],
              all_subscriptions: [],
            },
          },
        }
      case '/api/uptime/status':
        return { data: { success: true, data: uptimeGroups } }
      case '/api/data/self':
      case '/api/data':
        return { data: { success: true, data: spendRows } }
      default:
        throw new Error(`Unexpected dashboard request: ${url}`)
    }
  })
})

afterEach(() => {
  cleanup()
  client.clear()
  vi.restoreAllMocks()
  useAuthStore.setState(useAuthStore.getInitialState(), true)
  useSystemConfigStore.setState(useSystemConfigStore.getInitialState(), true)
})

async function renderOverview() {
  const router = createRouter({
    routeTree: createRootRoute({ component: OverviewDashboard }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  await router.load()
  return render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}

describe('overview dashboard', () => {
  it('leads with the balance and its spend, without performance monitoring or a setup guide', async () => {
    await renderOverview()

    expect(
      (await screen.findAllByRole('heading')).map((h) => h.textContent)
    ).toEqual(['Overview', 'Wallet balance'])
    expect(screen.getByRole('button', { name: 'Recharge' })).toHaveAttribute(
      'href',
      '/wallet'
    )
    expect(screen.queryByText(/Setup guide/)).not.toBeInTheDocument()
  })

  it('hides the uptime card when no monitor is configured', async () => {
    await renderOverview()

    await waitFor(() =>
      expect(api.get).toHaveBeenCalledWith('/api/uptime/status')
    )
    expect(screen.queryByText('Uptime')).not.toBeInTheDocument()
  })

  it('shows the uptime card once a monitor group exists', async () => {
    uptimeGroups = [{ categoryName: 'Core', monitors: [] }]
    await renderOverview()

    expect(await screen.findByText('Core')).toBeVisible()
    expect(screen.getByText('Uptime')).toBeVisible()
  })
})

it('refreshing summary usage advances the rolling range to the current time', async () => {
  const now = vi.spyOn(Date, 'now').mockReturnValue(1792051200000)
  await renderOverview()
  await waitFor(() =>
    expect(api.get).toHaveBeenCalledWith(
      '/api/data/self',
      expect.objectContaining({
        params: expect.objectContaining({ end_timestamp: 1792051200 }),
      })
    )
  )
  now.mockReturnValue(1792054800000)
  await act(async () => {
    await client.invalidateQueries({
      queryKey: ['dashboard', 'spend'],
    })
  })
  await waitFor(() =>
    expect(api.get).toHaveBeenCalledWith(
      '/api/data/self',
      expect.objectContaining({
        params: expect.objectContaining({
          start_timestamp: 1791968400,
          end_timestamp: 1792054800,
        }),
      })
    )
  )
})

it('pointing at a model in the ranking isolates it in the spend chart', async () => {
  const now = Math.floor(Date.now() / 1000)
  spendRows = [
    { model_name: 'gpt-5', created_at: now - 600, quota: 3000, count: 3 },
    { model_name: 'claude', created_at: now - 7200, quota: 1000, count: 1 },
  ]
  await renderOverview()

  const gpt = await screen.findByRole('button', { name: /gpt-5/ })
  const claude = screen.getByRole('button', { name: /claude/ })
  expect(gpt).toHaveAttribute('aria-pressed', 'false')

  fireEvent.mouseEnter(gpt)
  expect(gpt).toHaveAttribute('aria-pressed', 'true')
  expect(claude).toHaveAttribute('aria-pressed', 'false')

  fireEvent.blur(gpt)
  expect(gpt).toHaveAttribute('aria-pressed', 'false')
})

it('shows an empty ranking instead of zero-height bars when nothing was called', async () => {
  await renderOverview()

  expect(await screen.findByText('No model calls in this period')).toBeVisible()
  expect(screen.queryByTestId('spend-column')).not.toBeInTheDocument()
})

it('lets an admin switch to all users, which swaps the balance for site-wide spend', async () => {
  useAuthStore.getState().auth.setUser({
    id: 1,
    username: 'dashboard-admin',
    role: 10,
    quota: 1000000,
    used_quota: 1000,
    request_count: 1,
  })
  await renderOverview()

  fireEvent.click(await screen.findByRole('tab', { name: 'All users' }))

  expect(
    await screen.findByRole('heading', { name: 'Site-wide spend' })
  ).toBeVisible()
  expect(
    screen.queryByRole('button', { name: 'Recharge' })
  ).not.toBeInTheDocument()
  await waitFor(() =>
    expect(api.get).toHaveBeenCalledWith('/api/data', expect.anything())
  )
})

it('keeps the whose-usage switch and user analytics link away from regular users', async () => {
  await renderOverview()

  expect(await screen.findByRole('tab', { name: 'Today' })).toBeVisible()
  expect(
    screen.queryByRole('tab', { name: 'All users' })
  ).not.toBeInTheDocument()
  expect(
    screen.queryByRole('button', { name: 'User Analytics' })
  ).not.toBeInTheDocument()
  expect(screen.queryByText('Total consumed')).not.toBeInTheDocument()
})

it('today runs to midnight, leaving the rest of the day as empty future columns', async () => {
  // 2026-10-16 12:30 Beijing time.
  vi.spyOn(Date, 'now').mockReturnValue(1792125000000)
  await renderOverview()

  fireEvent.click(await screen.findByRole('tab', { name: 'Today' }))

  await waitFor(() =>
    expect(screen.getAllByTestId('spend-future')).toHaveLength(11)
  )
  expect(screen.getByText('24:00')).toBeVisible()
  expect(api.get).toHaveBeenLastCalledWith(
    '/api/data/self',
    expect.objectContaining({
      params: expect.objectContaining({
        start_timestamp: 1792080000,
        end_timestamp: 1792125000,
      }),
    })
  )
})
