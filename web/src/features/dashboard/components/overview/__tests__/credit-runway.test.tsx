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
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { CreditRunway } from '../credit-runway'

let client: QueryClient
let usageResponse: () => unknown

beforeEach(() => {
  useSystemConfigStore.setState(useSystemConfigStore.getInitialState(), true)
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  usageResponse = () => ({ data: { success: true, data: [] } })
  vi.spyOn(api, 'get').mockImplementation(async (url) => {
    if (url === '/api/status') return { data: { data: {} } }
    if (url === '/api/data/self') return usageResponse()
    throw new Error(`Unexpected request: ${url}`)
  })
})

afterEach(() => {
  cleanup()
  client.clear()
  vi.restoreAllMocks()
  useAuthStore.setState(useAuthStore.getInitialState(), true)
})

async function renderRunway(quota: number) {
  useAuthStore.getState().auth.setUser({ id: 1, username: 'u', role: 1, quota })
  const router = createRouter({
    routeTree: createRootRoute({ component: CreditRunway }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  await router.load()
  return render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}

describe('credit runway', () => {
  it('shows a flat strip and no runway estimate when nothing was spent', async () => {
    await renderRunway(1000)

    expect(
      await screen.findByRole('img', {
        name: /Spend per hour over the last 24 hours/,
      })
    ).toBeInTheDocument()
    expect(screen.getByText('No recent usage')).toBeVisible()
    expect(screen.getByText('Healthy')).toBeVisible()
  })

  it('warns when the balance lasts less than three days at the current rate', async () => {
    const now = Math.floor(Date.now() / 1000)
    usageResponse = () => ({
      data: {
        success: true,
        data: [{ created_at: now - 600, quota: 500, count: 3 }],
      },
    })
    await renderRunway(1000)

    expect(await screen.findByText('Low balance')).toBeVisible()
    expect(screen.getByText(/^~2 /)).toBeVisible()
  })

  it('replaces the strip with an alert when usage statistics fail to load', async () => {
    usageResponse = () => {
      throw new Error('stats down')
    }
    await renderRunway(1000)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Statistics unavailable'
    )
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })
})
