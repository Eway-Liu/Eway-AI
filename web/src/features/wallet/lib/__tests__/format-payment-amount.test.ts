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
import { expect, it } from 'vitest'

import { formatPaymentAmount } from '../format'

it('marks epay amounts as RMB', () => {
  expect(formatPaymentAmount(3650, 'alipay')).toBe('¥3,650')
  expect(formatPaymentAmount(73)).toBe('¥73')
})

it('leaves Stripe and Waffo amounts without a symbol', () => {
  expect(formatPaymentAmount(10, 'stripe')).toBe('10')
  expect(formatPaymentAmount(10, 'waffo')).toBe('10')
  expect(formatPaymentAmount(10, 'waffo_pancake')).toBe('10')
})

it('keeps the placeholder for invalid amounts', () => {
  expect(formatPaymentAmount('abc', 'alipay')).toBe('-')
})
