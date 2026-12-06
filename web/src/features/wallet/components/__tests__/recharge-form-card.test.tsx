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

import { RechargeFormCard } from '../recharge-form-card'

function renderCard() {
  render(
    <RechargeFormCard
      topupInfo={{
        enable_online_topup: true,
        enable_stripe_topup: false,
        pay_methods: [],
        min_topup: 1,
        stripe_min_topup: 1,
        amount_options: [],
        discount: {},
      }}
      presetAmounts={[]}
      selectedPreset={null}
      topupAmount={1}
      paymentAmount={1}
      calculating={false}
      paymentLoading={null}
      redemptionCode=''
      redeeming={false}
      onSelectPreset={vi.fn()}
      onTopupAmountChange={vi.fn()}
      onPaymentMethodSelect={vi.fn()}
      onRedemptionCodeChange={vi.fn()}
      onRedeem={vi.fn()}
    />
  )
}

it('opens on online top-up and keeps the redemption field out of view', () => {
  renderCard()
  expect(screen.getByRole('tab', { name: 'Online top-up' })).toHaveAttribute(
    'aria-selected',
    'true'
  )
  expect(screen.getByLabelText('Custom Amount')).toBeVisible()
  expect(screen.queryByLabelText('Redemption Code')).not.toBeInTheDocument()
})

it('switches to the redemption field when the redemption tab is chosen', async () => {
  renderCard()
  await userEvent.click(
    screen.getByRole('tab', { name: 'Redemption code top-up' })
  )
  expect(screen.getByLabelText('Redemption Code')).toBeVisible()
  expect(screen.queryByLabelText('Custom Amount')).not.toBeInTheDocument()
})
