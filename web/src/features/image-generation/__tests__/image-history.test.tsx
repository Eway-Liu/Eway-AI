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
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'

import { ImageHistory } from '../image-history'

test('offers a retry when the browser blocks access to local history', async () => {
  const open = vi.fn(() => {
    throw new DOMException('Local storage is blocked', 'SecurityError')
  })
  const previous = Object.getOwnPropertyDescriptor(window, 'indexedDB')
  Object.defineProperty(window, 'indexedDB', {
    configurable: true,
    value: { open },
  })
  const client = new QueryClient()
  const user = userEvent.setup()
  const screenRoot = render(
    <QueryClientProvider client={client}>
      <ImageHistory userId={1} />
    </QueryClientProvider>
  )
  try {
    await user.tab()
    expect(screen.getByRole('button', { name: 'Image history' })).toHaveFocus()
    await user.keyboard('{Enter}')
    const drawer = within(
      await screen.findByRole('dialog', { name: 'Image history' })
    )
    expect(
      await drawer.findByText('Could not load image history')
    ).toBeVisible()
    await user.click(drawer.getByRole('button', { name: 'Retry' }))
    expect(
      await drawer.findByText('Could not load image history')
    ).toBeVisible()
    expect(open).toHaveBeenCalledTimes(2)
  } finally {
    screenRoot.unmount()
    client.clear()
    if (previous) Object.defineProperty(window, 'indexedDB', previous)
    else Reflect.deleteProperty(window, 'indexedDB')
  }
})
