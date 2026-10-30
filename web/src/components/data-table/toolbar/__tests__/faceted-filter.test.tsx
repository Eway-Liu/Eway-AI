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
import {
  getCoreRowModel,
  getFacetedRowModel,
  getFacetedUniqueValues,
  useReactTable,
} from '@tanstack/react-table'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'

import { DataTableFacetedFilter } from '../faceted-filter'

function Fixture() {
  const table = useReactTable({
    data: [
      { status: 'enabled' },
      { status: 'enabled' },
      { status: 'disabled' },
    ],
    columns: [{ accessorKey: 'status' }],
    getCoreRowModel: getCoreRowModel(),
    getFacetedRowModel: getFacetedRowModel(),
    getFacetedUniqueValues: getFacetedUniqueValues(),
  })
  return (
    <DataTableFacetedFilter
      column={table.getColumn('status')}
      title='Status'
      options={[
        {
          label: 'Enabled',
          value: 'enabled',
          count: 0,
          iconNode: <span>Custom icon</span>,
          icon: FallbackIcon,
        },
        { label: 'Disabled', value: 'disabled', icon: FallbackIcon },
      ]}
    />
  )
}

function FallbackIcon() {
  return <span>Fallback icon</span>
}

it('prefers explicit zero counts and custom icons while retaining facet count fallbacks', async () => {
  const user = userEvent.setup()
  render(<Fixture />)
  await user.click(screen.getByRole('button', { name: 'Status' }))
  const enabled = within(screen.getByRole('option', { name: /Enabled/ }))
  expect(enabled.getByText('0')).toBeVisible()
  expect(enabled.queryByText('2')).not.toBeInTheDocument()
  expect(enabled.getByText('Custom icon')).toBeVisible()
  expect(enabled.queryByText('Fallback icon')).not.toBeInTheDocument()
  const disabled = within(screen.getByRole('option', { name: /Disabled/ }))
  expect(disabled.getByText('1')).toBeVisible()
  expect(disabled.getByText('Fallback icon')).toBeVisible()
})
