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
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'

import { api } from '@/lib/api'

import { ImageGeneration } from '..'

const standard = {
  sizes: ['auto', '1024x1024', '1536x1024', '1024x1536'],
  qualities: ['auto', 'low', 'medium', 'high'],
}
const catalog = {
  success: true,
  data: ['gpt-image-2', 'gpt-image-2.5-flare', 'custom'],
  parameters: {
    'gpt-image-2': standard,
    'gpt-image-2.5-flare': {
      ...standard,
      qualities: [...standard.qualities, 'xhigh', 'max'],
    },
  },
}

let client: QueryClient
function renderStudio() {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <ImageGeneration />
    </QueryClientProvider>
  )
  return userEvent.setup()
}
afterEach(() => client.clear())

test('lists the account models and their manual options before keyboard selection', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({ data: catalog })
  const user = renderStudio()
  const menu = await screen.findByRole('radiogroup', {
    name: /Supported models.*3/,
  })
  expect(menu).toHaveClass('overflow-y-auto')
  const models = within(menu).getAllByRole('radio')
  expect(models).toHaveLength(3)
  expect(models[0]).toBeChecked()
  expect(models[0]).toHaveAccessibleDescription(
    /Size presets \(3\).*Quality levels \(3\)/
  )
  expect(models[1]).toHaveAccessibleDescription(/Quality levels \(5\)/)
  expect(models[2]).toHaveAccessibleDescription(/Prompt only/)
  expect(
    screen.queryByRole('button', { name: 'Maximum' })
  ).not.toBeInTheDocument()
  await user.tab()
  expect(models[0]).toHaveFocus()
  await user.keyboard('{ArrowRight}')
  expect(models[1]).toBeChecked()
  expect(screen.getByRole('button', { name: 'Maximum' })).toBeVisible()
  expect(screen.getByRole('button', { name: 'Very high' })).toBeVisible()
})

test('switching to a standard model keeps the size but omits unsupported quality from generation', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({ data: catalog })
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: { data: [] } })
  const user = renderStudio()
  await user.click(await screen.findByRole('radio', { name: /flare/ }))
  await user.type(
    screen.getByRole('textbox', { name: 'Image prompt' }),
    'blue sky'
  )
  await user.click(screen.getByRole('button', { name: /Landscape/ }))
  await user.click(screen.getByRole('button', { name: 'Maximum' }))
  await user.click(screen.getByRole('radio', { name: 'gpt-image-2' }))
  expect(screen.getByRole('button', { name: /Landscape/ })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  expect(
    within(screen.getByRole('group', { name: 'Image quality' })).getByRole(
      'button',
      { name: 'Auto' }
    )
  ).toHaveAttribute('aria-pressed', 'true')
  await user.click(screen.getByRole('button', { name: 'Generate image' }))
  expect(await screen.findByText('The model returned no image')).toBeVisible()
  expect(post).toHaveBeenCalledWith(
    '/pg/images/generations',
    { model: 'gpt-image-2', prompt: 'blue sky', size: '1536x1024' },
    expect.anything()
  )
})

test('reset restores both automatic settings without clearing the prompt or changing the model', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({ data: catalog })
  const user = renderStudio()
  await user.click(await screen.findByRole('radio', { name: /flare/ }))
  const prompt = screen.getByRole('textbox')
  await user.type(prompt, 'a fern')
  await user.click(screen.getByRole('button', { name: /Portrait/ }))
  await user.click(screen.getByRole('button', { name: 'Very high' }))
  const reset = screen.getByRole('button', { name: 'Reset' })
  await user.click(reset)
  expect(reset).toBeDisabled()
  expect(prompt).toHaveValue('a fern')
  expect(screen.getByRole('radio', { name: /flare/ })).toBeChecked()
  expect(
    screen.getAllByRole('button', { name: 'Auto', pressed: true })
  ).toHaveLength(2)
})

test('locks model and parameter choices while sending the selected options and unlocks on failure', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({ data: catalog })
  let rejectRequest!: (error: Error) => void
  const request = new Promise<never>((_, reject) => {
    rejectRequest = reject
  })
  const post = vi.spyOn(api, 'post').mockReturnValue(request)
  const user = renderStudio()
  await user.click(await screen.findByRole('radio', { name: /flare/ }))
  await user.type(screen.getByRole('textbox'), 'a fern')
  await user.click(screen.getByRole('button', { name: /Square/ }))
  await user.click(screen.getByRole('button', { name: 'Very high' }))
  await user.click(screen.getByRole('button', { name: 'Generate image' }))
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith(
      '/pg/images/generations',
      {
        model: 'gpt-image-2.5-flare',
        prompt: 'a fern',
        size: '1024x1024',
        quality: 'xhigh',
      },
      expect.anything()
    )
  )
  const custom = screen.getByRole('radio', { name: /custom/ })
  expect(custom).toHaveAttribute('aria-disabled', 'true')
  expect(screen.getByRole('button', { name: 'High' })).toBeDisabled()
  rejectRequest(new Error('Generation failed'))
  await screen.findByRole('alert')
  await user.click(custom)
  expect(custom).toBeChecked()
  expect(screen.queryByText('Image quality')).not.toBeInTheDocument()
  expect(screen.queryByText('Image size')).not.toBeInTheDocument()
})

test('a prompt-only model requires text and generates without stale parameters', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({ data: catalog })
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { data: [{ b64_json: 'aW1hZ2U=' }] } })
  const user = renderStudio()
  await user.click(await screen.findByRole('button', { name: /Portrait/ }))
  await user.click(screen.getByRole('button', { name: 'High' }))
  await user.click(screen.getByRole('radio', { name: 'custom' }))
  const generate = screen.getByRole('button', { name: 'Generate image' })
  await user.click(generate)
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Enter an image prompt'
  )
  expect(post).not.toHaveBeenCalled()
  const prompt = screen.getByRole('textbox')
  expect(prompt).toHaveAttribute('aria-invalid', 'true')
  await user.type(prompt, 'white clouds')
  await user.click(generate)
  expect(
    await screen.findByRole('img', { name: 'Generated image' })
  ).toHaveAttribute('src', 'data:image/png;base64,aW1hZ2U=')
  expect(post).toHaveBeenCalledWith(
    '/pg/images/generations',
    { model: 'custom', prompt: 'white clouds' },
    expect.anything()
  )
})

test('retrying a failed catalog request with no available models leaves generation unavailable', async () => {
  vi.spyOn(api, 'get')
    .mockRejectedValueOnce(new Error('Offline'))
    .mockResolvedValueOnce({ data: { success: true, data: [] } })
  const user = renderStudio()
  await user.click(await screen.findByRole('button', { name: 'Retry' }))
  expect(await screen.findByText('No models available')).toBeVisible()
  expect(
    screen.queryByRole('button', { name: 'Generate image' })
  ).not.toBeInTheDocument()
})

test('a single long model name wraps and exposes only its advertised controls', async () => {
  const model =
    'custom-model-with-an-extraordinarily-long-unbroken-version-identifier'
  vi.spyOn(api, 'get').mockResolvedValue({
    data: {
      success: true,
      data: [model],
      parameters: { [model]: { sizes: ['auto', '512x512'], qualities: [] } },
    },
  })
  renderStudio()
  const menu = await screen.findByRole('radiogroup')
  expect(within(menu).getByText(model)).toHaveClass('[overflow-wrap:anywhere]')
  expect(within(menu).getByRole('radio')).toBeChecked()
  expect(screen.getByRole('button', { name: '512×512' })).toBeVisible()
  expect(screen.queryByText('Image quality')).not.toBeInTheDocument()
})
