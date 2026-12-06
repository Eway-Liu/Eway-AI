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

import type { TopupInfo } from '../../types'
import { OnlineTopupPanel } from '../online-topup-panel'

const topupInfo = {
  enable_online_topup: true,
  enable_stripe_topup: false,
  pay_methods: [
    { name: 'Alipay', type: 'alipay' },
    { name: 'WeChat', type: 'wxpay' },
    { name: 'Card', type: 'custom1', min_topup: 50 },
  ],
  min_topup: 1,
  stripe_min_topup: 1,
  amount_options: [],
  discount: {},
} as TopupInfo

function renderPanel(
  topupAmount: number,
  selectedPreset: number | null = null
) {
  const onPaymentMethodSelect = vi.fn()
  const onPaymentMethodChange = vi.fn()
  const onTopupAmountChange = vi.fn()
  render(
    <OnlineTopupPanel
      topupInfo={topupInfo}
      presetAmounts={[{ value: 10 }, { value: 20 }]}
      selectedPreset={selectedPreset}
      onSelectPreset={vi.fn()}
      topupAmount={topupAmount}
      onTopupAmountChange={onTopupAmountChange}
      paymentAmount={topupAmount * 7.3}
      calculating={false}
      paymentLoading={null}
      priceRatio={7.3}
      usdExchangeRate={1}
      onPaymentMethodSelect={onPaymentMethodSelect}
      onPaymentMethodChange={onPaymentMethodChange}
    />
  )
  return { onPaymentMethodSelect, onPaymentMethodChange, onTopupAmountChange }
}

it('preselects the first method and pays with it from the summary button', async () => {
  const { onPaymentMethodSelect } = renderPanel(10)
  expect(screen.getByRole('radio', { name: 'Alipay' })).toBeChecked()
  expect(screen.getByText('You pay').nextSibling).toHaveTextContent('¥73')
  await userEvent.click(screen.getByRole('button', { name: 'Pay with Alipay' }))
  expect(onPaymentMethodSelect).toHaveBeenCalledWith(
    expect.objectContaining({ type: 'alipay' })
  )
})

it('switches the pay button to the chosen method and reports the change', async () => {
  const { onPaymentMethodSelect, onPaymentMethodChange } = renderPanel(10)
  await userEvent.click(screen.getByRole('radio', { name: 'WeChat' }))
  expect(onPaymentMethodChange).toHaveBeenCalledWith(
    expect.objectContaining({ type: 'wxpay' })
  )
  await userEvent.click(screen.getByRole('button', { name: 'Pay with WeChat' }))
  expect(onPaymentMethodSelect).toHaveBeenCalledWith(
    expect.objectContaining({ type: 'wxpay' })
  )
})

it('blocks payment and explains the minimum when the amount is below the method minimum', async () => {
  const { onPaymentMethodSelect } = renderPanel(10)
  await userEvent.click(screen.getByRole('radio', { name: /^Card/ }))
  const pay = screen.getByRole('button', { name: 'Pay with Card' })
  expect(pay).toBeDisabled()
  expect(pay).toHaveAccessibleDescription('Minimum topup amount: $50')
  expect(onPaymentMethodSelect).not.toHaveBeenCalled()
})

it('shows presets in dollars with the RMB price and opens the custom tile on demand', async () => {
  const { onTopupAmountChange } = renderPanel(10, 10)
  expect(screen.getByRole('button', { name: /^\$10 / })).toHaveTextContent(
    'Pay ¥73'
  )
  expect(screen.queryByLabelText('Custom Amount')).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: /^Custom/ }))
  expect(onTopupAmountChange).toHaveBeenCalledWith(10)
})

it('edits the amount inside the custom tile when no preset is chosen', async () => {
  const { onTopupAmountChange } = renderPanel(10)
  const input = screen.getByLabelText('Custom Amount')
  expect(input).toHaveValue(10)
  await userEvent.type(input, '5')
  expect(onTopupAmountChange).toHaveBeenLastCalledWith(105)
})
