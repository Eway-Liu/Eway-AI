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
import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'

import { STATUS_QUERY_KEY } from '@/lib/status-query'
import { Route } from '@/routes/_authenticated/chat/$chatId'

it('embeds a configured web chat with scripts enabled and its origin isolated', () => {
  vi.spyOn(Route, 'useParams').mockReturnValue({ chatId: '0' })
  const client = new QueryClient()
  client.setQueryData(STATUS_QUERY_KEY, {
    chats: [{ 'Test chat': 'https://chat.example/' }],
  })
  const Chat = Route.options.component
  if (!Chat) throw new Error('Chat route has no component')
  try {
    render(
      <QueryClientProvider client={client}>
        <Chat />
      </QueryClientProvider>
    )
    const frame = screen.getByTitle('Chat preset: Test chat')
    expect(frame).toHaveAttribute('src', 'https://chat.example/')
    expect(frame).toHaveAttribute('allow', 'camera; microphone')
    const permissions = frame.getAttribute('sandbox')?.split(' ')
    expect(permissions).toEqual(
      expect.arrayContaining([
        'allow-scripts',
        'allow-forms',
        'allow-downloads',
      ])
    )
    expect(permissions).not.toContain('allow-same-origin')
  } finally {
    client.clear()
  }
})
