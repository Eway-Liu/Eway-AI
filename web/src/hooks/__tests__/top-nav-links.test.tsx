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
import { renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, expect, it } from 'vitest'

import { STATUS_QUERY_KEY } from '@/lib/status-query'
import { useAuthStore } from '@/stores/auth-store'

import { useTopNavLinks } from '../use-top-nav-links'

afterEach(() => useAuthStore.getState().auth.reset())

function docsLink() {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  })
  client.setQueryData(STATUS_QUERY_KEY, { docs_link: 'https://example.com' })
  const { result } = renderHook(() => useTopNavLinks(), {
    wrapper: (props: { children: ReactNode }) => (
      <QueryClientProvider client={client}>
        {props.children}
      </QueryClientProvider>
    ),
  })
  return result.current.find((link) => link.title === 'Docs')
}

it('opens the console documents in the same tab even when an outside docs link is set', () => {
  useAuthStore.getState().auth.setUser({ id: 1, username: 'user', role: 1 })
  const link = docsLink()
  expect(link).toMatchObject({ href: '/docs', requiresAuth: false })
  expect(link?.external).toBeFalsy()
})

it('asks visitors to sign in before opening the documents', () => {
  expect(docsLink()).toMatchObject({ href: '/docs', requiresAuth: true })
})
