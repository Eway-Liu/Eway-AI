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
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'

import { WebPreview, WebPreviewBody, WebPreviewConsole } from '../web-preview'

it('allows preview scripts and forms while keeping the iframe origin isolated', () => {
  render(
    <WebPreview defaultUrl='https://preview.example'>
      <WebPreviewBody />
    </WebPreview>
  )
  const frame = screen.getByTitle('Preview')
  const permissions = frame.getAttribute('sandbox')?.split(' ')
  expect(frame).toHaveAttribute('src', 'https://preview.example')
  expect(permissions).toEqual(
    expect.arrayContaining(['allow-scripts', 'allow-forms'])
  )
  expect(permissions).not.toContain('allow-same-origin')
})

it('keeps repeated console entries when a different entry is prepended', async () => {
  const consoleError = vi
    .spyOn(console, 'error')
    .mockImplementation(() => undefined)
  const user = userEvent.setup()
  const repeated = {
    level: 'log' as const,
    message: 'Repeated entry',
    timestamp: new Date('2026-10-30T00:00:00Z'),
  }
  const { rerender } = render(
    <WebPreview>
      <WebPreviewConsole logs={[repeated, repeated]} />
    </WebPreview>
  )
  await user.click(screen.getByRole('button', { name: 'Console' }))
  expect(screen.getAllByText('Repeated entry')).toHaveLength(2)
  rerender(
    <WebPreview>
      <WebPreviewConsole
        logs={[{ ...repeated, message: 'Earlier entry' }, repeated, repeated]}
      />
    </WebPreview>
  )
  expect(screen.getByText('Earlier entry')).toBeVisible()
  expect(screen.getAllByText('Repeated entry')).toHaveLength(2)
  expect(consoleError).not.toHaveBeenCalled()
})
