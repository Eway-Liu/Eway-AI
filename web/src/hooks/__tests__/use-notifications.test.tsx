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
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { expect, it } from 'vitest'

import { STATUS_QUERY_KEY } from '@/lib/status-query'

import { useNotifications } from '../use-notifications'

function openWith(notice: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  })
  client.setQueryData(STATUS_QUERY_KEY, {
    announcements_enabled: true,
    announcements: [{ id: `announcement-for-${notice}`, content: 'Sale' }],
  })
  client.setQueryData(['notice'], { success: true, data: notice })
  const { result } = renderHook(() => useNotifications(), {
    wrapper: (props: { children: ReactNode }) => (
      <QueryClientProvider client={client}>
        {props.children}
      </QueryClientProvider>
    ),
  })
  act(() => result.current.setPopoverOpen(true))
  return result.current
}

it('opens on the announcements and clears the count when only they are unread', () => {
  const notifications = openWith('')
  expect(notifications.activeTab).toBe('announcements')
  expect(notifications.unreadCount).toBe(0)
})

it('opens on an unread notice first', () => {
  const notifications = openWith('Maintenance tonight')
  expect(notifications.activeTab).toBe('notice')
  expect(notifications.unreadAnnouncementsCount).toBe(1)
})
