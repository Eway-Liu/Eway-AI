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
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { Wallet } from '..'

vi.mock('@/components/layout', () => {
  const Layout = (props: { children: React.ReactNode }) => props.children
  Layout.Title = Layout
  Layout.Content = Layout
  return { SectionPageLayout: Layout }
})

it('opens the purchase dialog from a subscription plan on the wallet page', async () => {
  vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
    let data: unknown = {}
    if (url === '/api/subscription/plans') {
      data = [
        {
          plan: {
            id: 1,
            title: 'Pro Monthly',
            price_amount: 20,
            duration_unit: 'month',
            duration_value: 1,
            total_amount: 1000,
          },
        },
      ]
    }
    return { data: { success: true, data } }
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Wallet />
    </QueryClientProvider>
  )

  await userEvent.click(
    await screen.findByRole('button', { name: 'Subscribe Now' })
  )

  expect(
    await screen.findByRole('button', { name: 'Pay with Balance' })
  ).toBeInTheDocument()
})

it('labels the billing preference as the source of charges and makes no model access claim', async () => {
  vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
    const data =
      url === '/api/subscription/self'
        ? {
            billing_preference: 'wallet_first',
            subscriptions: [],
            all_subscriptions: [
              {
                subscription: {
                  id: 1,
                  user_id: 1,
                  plan_id: 1,
                  status: 'expired',
                  start_time: 1,
                  end_time: 2,
                  amount_total: 1000,
                  amount_used: 0,
                },
              },
            ],
          }
        : []
    return { data: { success: true, data } }
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Wallet />
    </QueryClientProvider>
  )

  const control = await screen.findByRole('combobox', {
    name: 'Charge usage to',
  })
  expect(control).toHaveTextContent('Wallet First')
  expect(screen.queryByText(/model access/i)).not.toBeInTheDocument()
})
