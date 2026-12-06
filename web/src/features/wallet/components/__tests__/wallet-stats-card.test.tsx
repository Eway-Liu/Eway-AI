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
import { expect, it } from 'vitest'

import { WalletStatsCard } from '../wallet-stats-card'

const user = {
  id: 1,
  username: 'wallet-owner',
  quota: 1000000,
  used_quota: 250000,
  request_count: 182404,
  aff_quota: 0,
  aff_history_quota: 0,
  aff_count: 0,
  group: 'default',
}

it('shows balance, total spent and total calls with the balance as the heading', () => {
  render(<WalletStatsCard user={user} />)
  const balance = screen.getByRole('region', { name: 'Current Balance' })
  expect(balance).toHaveTextContent('$2')
  expect(screen.getByText('Total spent').nextSibling).toHaveTextContent('$0.5')
  expect(screen.getByText('Total calls').nextSibling).toHaveTextContent(
    '182,404'
  )
})

it('offers no add-funds buttons in the balance header', () => {
  render(<WalletStatsCard user={user} />)
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})
