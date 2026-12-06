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
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { OverviewDashboard } from '../overview-dashboard'

let client: QueryClient
let uptimeGroups: unknown[]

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
      case '/api/uptime/status':
        return { data: { success: true, data: uptimeGroups } }
      case '/api/data/self':
        return { data: { success: true, data: [] } }
      case '/api/group-status':
        return {
          data: {
            success: true,
            data: { window_start: 0, window_end: 0, groups: [] },
          },
        }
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
  it('leads with the credit runway, then performance monitoring, and no setup guide', async () => {
    await renderOverview()

    expect(
      (await screen.findAllByRole('heading')).map((h) => h.textContent)
    ).toEqual(['Overview', 'Credit remaining', 'Performance Monitor'])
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
      queryKey: ['dashboard', 'overview', 'summary-sparklines'],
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
