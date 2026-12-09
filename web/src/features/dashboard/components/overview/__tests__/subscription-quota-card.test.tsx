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
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { SubscriptionQuotaCard } from '../subscription-quota-card'

const DAY = 86400
const nowSeconds = () => Math.floor(Date.now() / 1000)

function subscription(overrides: Record<string, unknown>) {
  return {
    subscription: {
      id: 1,
      user_id: 1,
      plan_id: 1,
      status: 'active',
      start_time: nowSeconds() - DAY,
      end_time: nowSeconds() + 10 * DAY,
      amount_total: 1000000,
      amount_used: 250000,
      ...overrides,
    },
  }
}

function mockSubscriptions(subscriptions: unknown[]) {
  vi.spyOn(api, 'get').mockResolvedValue({
    data: {
      success: true,
      data: {
        billing_preference: 'subscription_first',
        subscriptions,
        all_subscriptions: subscriptions,
      },
    },
  })
}

function renderCard() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <SubscriptionQuotaCard />
    </QueryClientProvider>
  )
}

beforeEach(() => vi.restoreAllMocks())
afterEach(cleanup)

describe('subscription quota card', () => {
  it('shows remaining quota, percent used and days left for an active subscription', async () => {
    mockSubscriptions([subscription({})])
    renderCard()

    expect(await screen.findByText('Subscription quota')).toBeVisible()
    expect(screen.getByRole('progressbar')).toHaveAttribute(
      'aria-valuenow',
      '25'
    )
    expect(screen.getByText('25%')).toBeVisible()
    expect(screen.getByText('10 days remaining')).toBeVisible()
  })

  it('adds up several subscriptions and counts down to the one that ends first', async () => {
    mockSubscriptions([
      subscription({ id: 1, amount_total: 1000000, amount_used: 500000 }),
      subscription({
        id: 2,
        amount_total: 1000000,
        amount_used: 0,
        end_time: nowSeconds() + 3 * DAY,
      }),
    ])
    renderCard()

    expect(await screen.findByText('3 days remaining')).toBeVisible()
    expect(screen.getByText('25%')).toBeVisible()
  })

  it('shows unlimited without a usage bar when a plan has no cap', async () => {
    mockSubscriptions([subscription({ amount_total: 0, amount_used: 0 })])
    renderCard()

    expect(await screen.findByText('Unlimited')).toBeVisible()
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  })

  it('labels the preference control as the source of charges and reflects the saved choice', async () => {
    mockSubscriptions([subscription({})])
    renderCard()

    const control = await screen.findByRole('combobox', {
      name: 'Charge usage to',
    })
    expect(control).toHaveTextContent('Subscription First')
    expect(
      screen.getByText(
        'Usage is charged to subscription quota first, then the wallet.'
      )
    ).toBeVisible()
  })

  it('renders nothing when there is no valid subscription', async () => {
    mockSubscriptions([
      subscription({ status: 'expired' }),
      subscription({ id: 2, end_time: nowSeconds() - DAY }),
    ])
    const { container } = renderCard()

    await vi.waitFor(() => expect(api.get).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })
})
