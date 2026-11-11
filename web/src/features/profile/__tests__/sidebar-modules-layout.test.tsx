import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { SidebarModulesCard } from '../components/sidebar-modules-card'

afterEach(() => vi.restoreAllMocks())

it('keeps module switches accessible and disabled when their section is off in the flat layout', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({ data: { success: true, data: {} } })
  const user = userEvent.setup()
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  client.setQueryData(['status'], { SidebarModulesAdmin: '' })
  render(
    <QueryClientProvider client={client}>
      <SidebarModulesCard />
    </QueryClientProvider>
  )
  const section = screen.getByRole('switch', { name: 'Console Area' })
  await waitFor(() => expect(section).toBeChecked())
  const module = screen.getByRole('switch', { name: 'Token Management' })
  expect(module).toBeEnabled()
  expect(module.parentElement).not.toHaveClass('border', 'rounded-lg')
  await user.click(section)
  expect(module).toHaveAttribute('aria-disabled', 'true')
})
