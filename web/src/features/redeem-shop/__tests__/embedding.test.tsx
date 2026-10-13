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
import { describe, expect, it } from 'vitest'

import { RedeemShop } from '..'

describe('redemption shop', () => {
  it('opens the specified shop in an accessible frame that fills the content area', () => {
    render(<RedeemShop />)
    const frame = screen.getByTitle('Buy Redemption Codes')
    expect(frame).toHaveAttribute('src', 'https://catfk.com/shop/VN2RQB7I')
    expect(frame).toHaveClass('h-full', 'w-full')
  })

  it('provides a keyboard accessible new-window link for payment or embedding issues', async () => {
    render(<RedeemShop />)
    const link = screen.getByRole('link', { name: 'Open in new window' })
    expect(link).toHaveAttribute('href', 'https://catfk.com/shop/VN2RQB7I')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    await userEvent.tab()
    expect(link).toHaveFocus()
  })
})
