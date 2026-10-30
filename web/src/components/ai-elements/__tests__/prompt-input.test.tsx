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
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import {
  PromptInput,
  PromptInputAttachments,
  PromptInputTextarea,
  PromptInputProvider,
} from '../prompt-input'

afterEach(() => {
  vi.unstubAllGlobals()
})

it('retains an attachment after conversion fails and submits it successfully on retry', async () => {
  class FileURL extends URL {
    static createObjectURL = vi.fn(() => 'blob:test')
    static revokeObjectURL = vi.fn()
  }
  vi.stubGlobal('URL', FileURL)
  const fetchFile = vi
    .fn()
    .mockRejectedValueOnce(new Error('File read failed'))
    .mockResolvedValue({
      blob: async () => new Blob(['hello'], { type: 'text/plain' }),
    })
  vi.stubGlobal('fetch', fetchFile)
  const onSubmit = vi.fn()
  const user = userEvent.setup()
  render(
    <PromptInput onSubmit={onSubmit}>
      <PromptInputTextarea />
      <PromptInputAttachments>
        {(file) => <span>{file.filename}</span>}
      </PromptInputAttachments>
      <button type='submit'>Send</button>
    </PromptInput>
  )
  fireEvent.change(screen.getByLabelText('Upload files'), {
    target: {
      files: [new File(['hello'], 'note.txt', { type: 'text/plain' })],
    },
  })
  await user.click(screen.getByRole('button', { name: 'Send' }))
  expect(await screen.findByText('note.txt')).toBeVisible()
  expect(onSubmit).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Send' }))
  await waitFor(() =>
    expect(onSubmit).toHaveBeenCalledWith(
      {
        text: '',
        files: [
          expect.objectContaining({
            filename: 'note.txt',
            url: 'data:text/plain;base64,aGVsbG8=',
          }),
        ],
      },
      expect.anything()
    )
  )
  await waitFor(() =>
    expect(screen.queryByText('note.txt')).not.toBeInTheDocument()
  )
})

it.each(['sync', 'async'] as const)(
  'retains provider text on %s submission failure and clears it after retry succeeds',
  async (failure) => {
    const onSubmit = vi
      .fn<() => void | Promise<void>>()
      .mockImplementationOnce(() => {
        if (failure === 'sync') throw new Error('Submit failed')
        return Promise.reject(new Error('Submit failed'))
      })
      .mockResolvedValueOnce(undefined)
    const user = userEvent.setup()
    render(
      <PromptInputProvider initialInput='Draft message'>
        <PromptInput onSubmit={onSubmit}>
          <PromptInputTextarea aria-label='Message' />
          <button type='submit'>Send</button>
        </PromptInput>
      </PromptInputProvider>
    )
    await user.click(screen.getByRole('button', { name: 'Send' }))
    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('textbox', { name: 'Message' })).toHaveValue(
      'Draft message'
    )
    await user.click(screen.getByRole('button', { name: 'Send' }))
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'Message' })).toHaveValue('')
    )
    expect(onSubmit).toHaveBeenCalledTimes(2)
  }
)
