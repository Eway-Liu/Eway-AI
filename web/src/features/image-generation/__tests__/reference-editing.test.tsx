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
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createInstance } from 'i18next'
import { I18nextProvider } from 'react-i18next'
import { afterEach, expect, test, vi } from 'vitest'

import { api } from '@/lib/api'

import { ImageGeneration } from '..'
import { ImageModelMenu } from '../ImageModelMenu'

const editor = 'gpt-image-2.6-flare'
const generator = 'gpt-image-2'
const png =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const reference = new File(
  [Uint8Array.from(atob(png), (c) => c.charCodeAt(0))],
  'sample.png',
  { type: 'image/png' }
)
let client: QueryClient | undefined

async function renderEditor() {
  const standard = {
    sizes: ['auto', '1024x1024'],
    qualities: ['auto', 'low', 'medium', 'high'],
  }
  const parameters = {
    [editor]: {
      ...standard,
      qualities: [...standard.qualities, 'xhigh', 'max'],
      complexities: ['low', 'medium', 'high'],
      backgrounds: ['auto', 'transparent', 'opaque'],
      output_formats: ['png', 'jpeg', 'webp'],
      max_references: 2,
      max_reference_bytes: 1024,
    },
    [generator]: standard,
  }
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: [editor, generator], parameters },
  })
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL() {
        return 'blob:local-sample'
      }
      static revokeObjectURL() {}
    }
  )
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <ImageGeneration />
    </QueryClientProvider>
  )
  const picker = await screen.findByLabelText('Add reference images', {
    selector: 'input',
  })
  return { user: userEvent.setup(), picker }
}
afterEach(() => {
  client?.clear()
  client = undefined
  vi.unstubAllGlobals()
})

test('uploading a reference sends a data URL and independent planning and rendering levels', async () => {
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { data: [{ b64_json: png }] } })
  const { user, picker } = await renderEditor()
  await user.upload(picker, reference)
  expect(await screen.findByRole('img', { name: 'sample.png' })).toBeVisible()
  await user.type(screen.getByRole('textbox'), 'turn it blue')
  await user.click(screen.getByRole('button', { name: 'Maximum' }))
  const planning = within(
    screen.getByRole('group', { name: 'Planning complexity' })
  )
  await user.click(planning.getByRole('button', { name: 'Low' }))
  await user.selectOptions(
    screen.getByRole('combobox', { name: 'Image background' }),
    'transparent'
  )
  await user.selectOptions(
    screen.getByRole('combobox', { name: 'Output format' }),
    'webp'
  )
  await user.click(screen.getByRole('button', { name: 'Edit image' }))
  expect(
    await screen.findByRole('img', { name: 'Generated image' })
  ).toBeVisible()
  expect(post).toHaveBeenCalledWith(
    '/pg/images/generations',
    {
      model: editor,
      prompt: 'turn it blue',
      quality: 'max',
      complexity: 'low',
      background: 'transparent',
      output_format: 'webp',
      images: [{ image_url: `data:image/png;base64,${png}` }],
    },
    expect.anything()
  )
})

test('switching to a generation-only model clears references and unsupported options', async () => {
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { data: [{ b64_json: png }] } })
  const { user, picker } = await renderEditor()
  await user.upload(picker, reference)
  await user.click(
    within(
      screen.getByRole('group', { name: 'Planning complexity' })
    ).getByRole('button', { name: 'High' })
  )
  await user.click(screen.getByRole('radio', { name: generator }))
  expect(screen.queryByText('Planning complexity')).not.toBeInTheDocument()
  expect(
    screen.queryByRole('button', { name: 'Add reference images' })
  ).not.toBeInTheDocument()
  await user.type(screen.getByRole('textbox'), 'a flower')
  await user.click(screen.getByRole('button', { name: 'Generate image' }))
  await screen.findByRole('img', { name: 'Generated image' })
  expect(post).toHaveBeenCalledWith(
    '/pg/images/generations',
    { model: generator, prompt: 'a flower' },
    expect.anything()
  )
  await user.click(screen.getByRole('radio', { name: editor }))
  expect(
    screen.queryByRole('img', { name: 'sample.png' })
  ).not.toBeInTheDocument()
})

test('transparent backgrounds exclude JPEG and reset restores the available formats', async () => {
  const { user } = await renderEditor()
  const format = screen.getByRole('combobox', { name: 'Output format' })
  const background = screen.getByRole('combobox', { name: 'Image background' })
  await user.selectOptions(format, 'jpeg')
  await user.selectOptions(background, 'transparent')
  expect(format).toHaveValue('')
  expect(screen.getByRole('option', { name: 'JPEG' })).toBeDisabled()
  await user.click(screen.getByRole('button', { name: 'Reset' }))
  expect(background).toHaveValue('auto')
  expect(screen.getByRole('option', { name: 'JPEG' })).toBeEnabled()
})

test('oversize or excessive attachments leave existing previews removable without submitting', async () => {
  const { user, picker } = await renderEditor()
  await user.upload(picker, reference)
  await user.upload(
    picker,
    new File([new Uint8Array(1024)], 'large.png', { type: 'image/png' })
  )
  expect(screen.getByRole('alert')).toHaveTextContent('Could not add')
  await user.click(screen.getByRole('button', { name: 'Remove sample.png' }))
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  await user.upload(picker, [reference, reference, reference])
  expect(screen.getByRole('alert')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Generate image' })).toBeEnabled()
  expect(
    screen.queryByRole('img', { name: 'sample.png' })
  ).not.toBeInTheDocument()
})

test('switching languages updates capability counts and preserves the selected model', async () => {
  const languages = [
    ['zhCN', 'zh', '5 档画质'],
    ['zhTW', 'zh-TW', '5 段畫質'],
    ['fr', 'fr', 'Niveaux de qualité (5)'],
    ['ja', 'ja', '画質 5 段階'],
    ['ru', 'ru', 'Уровни качества (5)'],
    ['vi', 'vi', 'Mức chất lượng (5)'],
    ['en', 'en', 'Quality levels (5)'],
  ] as const
  const i18n = createInstance()
  await i18n.init({ lng: 'en', fallbackLng: 'en', resources: {} })
  for (const [language, file] of languages) {
    const locale = await import(`../../../i18n/locales/${file}.json`)
    i18n.addResourceBundle(language, 'translation', locale.default.translation)
  }
  render(
    <I18nextProvider i18n={i18n}>
      <ImageModelMenu
        models={[editor]}
        parameters={{
          [editor]: {
            sizes: ['auto'],
            qualities: ['auto', 'low', 'medium', 'high', 'xhigh', 'max'],
          },
        }}
        model={editor}
        disabled={false}
        onModelChange={vi.fn()}
      />
    </I18nextProvider>
  )
  for (const [language, , summary] of [
    ...languages,
    ['not a language', '', 'Quality levels (5)'],
  ]) {
    await act(async () => {
      await i18n.changeLanguage(language)
    })
    const choice = screen.getByRole('radio', { name: editor })
    expect(choice).toBeChecked()
    expect(choice).toHaveAccessibleDescription(summary)
  }
})
