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
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import * as statusData from '@/features/dashboard/hooks/use-status-data'

import { AnnouncementsPanel } from '../announcements-panel'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('keeps announcements beyond the first three hidden until View all is pressed', async () => {
  vi.spyOn(statusData, 'useAnnouncements').mockReturnValue({
    loading: false,
    items: ['Newest', 'Second', 'Third', 'Oldest'].map((content, id) => ({
      id,
      content,
    })),
  })
  render(<AnnouncementsPanel />)
  expect(screen.getByText('Newest')).toBeVisible()
  expect(screen.queryByText('Oldest')).not.toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'View all' }))

  expect(screen.getByText('Oldest')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Show less' })).toHaveAttribute(
    'aria-expanded',
    'true'
  )
})

it('leads with the first line and keeps the line breaks of the rest', () => {
  vi.spyOn(statusData, 'useAnnouncements').mockReturnValue({
    loading: false,
    items: [
      {
        id: 1,
        content: '**Holiday offer**\n\nInvite friends\n- 1 friend\n- 3 friends',
      },
    ],
  })
  render(<AnnouncementsPanel />)

  expect(screen.getByText('Holiday offer')).toBeVisible()
  const body = screen.getByText(/Invite friends/)
  expect(body.textContent).toBe('Invite friends\n• 1 friend\n• 3 friends')
  expect(body).toHaveClass('whitespace-pre-line')
})
