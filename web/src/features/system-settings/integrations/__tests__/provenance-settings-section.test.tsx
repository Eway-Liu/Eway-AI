import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, expect, test, vi } from 'vitest'

import { api } from '@/lib/api'

import { SettingsPageProvider } from '../../components/settings-page-context'
import { ProvenanceSettingsSection } from '../provenance-settings-section'

function Fixture() {
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  return (
    <>
      <div ref={setContainer} />
      <SettingsPageProvider actionsContainer={container}>
        <ProvenanceSettingsSection
          defaultValues={{ group: 'Claude-Pro', base_url: '' }}
        />
      </SettingsPageProvider>
    </>
  )
}

afterEach(() => vi.restoreAllMocks())

test('saving a new address keeps the stored key when the key field is blank', async () => {
  const put = vi
    .spyOn(api, 'put')
    .mockResolvedValue({ data: { success: true, message: '' } })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Fixture />
    </QueryClientProvider>
  )

  await userEvent.type(
    screen.getByLabelText('Provenance API address'),
    'https://up.example/provenance-access/45/'
  )
  await userEvent.click(screen.getByRole('button', { name: /save/i }))

  await waitFor(() => expect(put).toHaveBeenCalledTimes(1))
  expect(put.mock.calls[0][1]).toEqual({
    key: 'provenance_setting.base_url',
    value: 'https://up.example/provenance-access/45',
  })
})

test('an address without the upstream group is refused instead of saved', async () => {
  const put = vi.spyOn(api, 'put')
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Fixture />
    </QueryClientProvider>
  )

  const address = screen.getByLabelText('Provenance API address')
  await userEvent.type(address, 'https://up.example')
  await userEvent.click(screen.getByRole('button', { name: /save/i }))

  await waitFor(() => expect(address).toHaveAttribute('aria-invalid', 'true'))
  expect(put).not.toHaveBeenCalled()
})
