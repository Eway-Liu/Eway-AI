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
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { CodexSetupDialog } from '../codex-setup-dialog'

let client: QueryClient

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  localStorage.setItem(
    'status',
    JSON.stringify({ server_address: 'https://gateway.example' })
  )
})

afterEach(() => {
  client.clear()
  localStorage.clear()
  vi.unstubAllGlobals()
})

function renderDialog(onOpenChange = vi.fn()) {
  render(
    <QueryClientProvider client={client}>
      <CodexSetupDialog
        onOpenChange={onOpenChange}
        tokenKey='sk-test-only'
        tokenId={7}
      />
    </QueryClientProvider>
  )
}

it('waits for token models before allowing download and shows only models returned for that token', async () => {
  let resolve!: (response: Response) => void
  const fetchMock = vi.fn().mockReturnValue(
    new Promise<Response>((done) => {
      resolve = done
    })
  )
  vi.stubGlobal('fetch', fetchMock)
  renderDialog()
  expect(screen.getByRole('status')).toHaveTextContent('Loading...')
  expect(
    screen.queryByRole('button', { name: 'Download' })
  ).not.toBeInTheDocument()

  resolve(
    new Response(
      JSON.stringify({ data: [{ id: 'gpt-test' }, { id: 'other-test' }] })
    )
  )
  const input = await screen.findByRole('combobox', { name: 'Primary Model' })
  expect(input).toHaveValue('gpt-test')
  expect(fetchMock).toHaveBeenCalledWith(
    '/v1/models',
    expect.objectContaining({
      headers: { Authorization: 'Bearer sk-test-only' },
      credentials: 'omit',
      cache: 'no-store',
    })
  )
  const user = userEvent.setup()
  await user.click(input)
  await user.click(screen.getByRole('option', { name: 'other-test' }))
  expect(input).toHaveValue('other-test')
  expect(screen.getByRole('dialog')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Download' })).toBeEnabled()
})

it('downloads the selected platform script and selected model and copies through the shared copy button', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ data: [{ id: 'gpt-test' }] }))
      )
  )
  const user = userEvent.setup()
  renderDialog()
  await screen.findByRole('button', { name: 'Download' })
  const createUrl = vi.fn().mockReturnValue('blob:test-script')
  vi.spyOn(URL, 'createObjectURL').mockImplementation(createUrl)
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
  const filenames: string[] = []
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement
  ) {
    filenames.push(this.download)
  })
  const copy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()

  await user.click(screen.getByRole('button', { name: 'Copy script' }))
  expect(copy).toHaveBeenCalledWith(
    expect.stringContaining('#!/usr/bin/env bash')
  )
  await user.click(screen.getByRole('button', { name: 'Download' }))
  expect(filenames).toEqual(['new-api-codex-config.sh'])
  expect(await (createUrl.mock.calls[0][0] as Blob).text()).toContain(
    'model = "gpt-test"'
  )

  await user.click(screen.getByRole('tab', { name: 'Windows' }))
  expect(screen.getByRole('tab', { name: 'Windows' })).toHaveAttribute(
    'aria-selected',
    'true'
  )
  await user.click(screen.getByRole('button', { name: 'Download' }))
  expect(filenames[1]).toBe('new-api-codex-config.ps1')
  expect(await (createUrl.mock.calls[1][0] as Blob).text()).toContain(
    "$ErrorActionPreference = 'Stop'"
  )
})

it('blocks exports after a rejected model request and lets the user retry', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 401 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: [{ id: 'gpt-test' }] }))
      )
  )
  renderDialog()
  expect(await screen.findByText('Failed to load models')).toBeVisible()
  expect(
    screen.queryByRole('button', { name: 'Download' })
  ).not.toBeInTheDocument()
  await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }))
  expect(await screen.findByRole('button', { name: 'Download' })).toBeEnabled()
})

it('blocks script export when the configured server uses unencrypted remote HTTP', async () => {
  localStorage.setItem(
    'status',
    JSON.stringify({ server_address: 'http://gateway.example' })
  )
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ data: [{ id: 'gpt-test' }] }))
      )
  )
  renderDialog()
  expect(
    await screen.findByText(
      'Cannot generate the script. Check the API key, model and HTTPS server address.'
    )
  ).toBeVisible()
  expect(
    screen.queryByRole('button', { name: 'Download' })
  ).not.toBeInTheDocument()
})

it('supports keyboard platform selection and closing with Escape', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ data: [{ id: 'gpt-test' }] }))
      )
  )
  const onOpenChange = vi.fn()
  const user = userEvent.setup()
  renderDialog(onOpenChange)
  await screen.findByRole('button', { name: 'Download' })
  await user.click(screen.getByRole('tab', { name: 'macOS / Linux' }))
  await user.keyboard('{ArrowRight}')
  expect(screen.getByRole('tab', { name: 'Windows' })).toHaveFocus()
  await user.keyboard('{Enter}')
  await waitFor(() =>
    expect(screen.getByRole('tab', { name: 'Windows' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
  )
  await user.keyboard('{Escape}')
  expect(onOpenChange).toHaveBeenCalledWith(
    false,
    expect.objectContaining({ reason: 'escape-key' })
  )
})
