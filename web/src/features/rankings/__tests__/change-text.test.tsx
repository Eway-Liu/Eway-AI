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

import { GrowthText } from '../components/growth-text'

it.each([
  [657801, '↑657801%', 'text-destructive'],
  [14.4, '↑14.4%', 'text-destructive'],
  [-42.7, '↓42.7%', 'text-success'],
  [0, '0%', 'text-muted-foreground'],
  [Number.NaN, '0%', 'text-muted-foreground'],
])('shows a change of %s as %s in %s', (value, text, color) => {
  render(<GrowthText value={value} isNew={false} />)

  const change = screen.getByText(text)
  expect(change).toHaveTextContent(new RegExp(`^${text}$`))
  expect(change).toHaveClass(color)
})

it('shows an entry with no earlier usage as new instead of a percent', () => {
  render(<GrowthText value={100} isNew />)

  expect(screen.getByText('New entry')).toHaveClass('text-destructive')
  expect(screen.queryByText(/%/)).not.toBeInTheDocument()
})
