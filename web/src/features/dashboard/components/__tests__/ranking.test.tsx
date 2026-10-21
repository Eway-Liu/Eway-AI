import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test } from 'vitest'

import { ThemeProvider } from '@/context/theme-provider'

import { ChartRanking } from '../ui/chart-ranking'

test('ranking reveals all fifty names and exact values on demand', async () => {
  const items = Array.from({ length: 50 }, (_, index) => ({
    label: `long-model-name-${index}-for-responsive-layout`,
    value: 50 - index,
    display: String(50 - index),
    share: 2,
  }))
  render(
    <ThemeProvider>
      <ChartRanking items={items} label='Ranking' />
    </ThemeProvider>
  )
  const group = screen.getByRole('group', { name: 'Ranking' })
  expect(within(group).getAllByRole('listitem')).toHaveLength(10)
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'View all' }))
  expect(within(group).getAllByRole('listitem')).toHaveLength(50)
  expect(screen.getByText(items[49].label)).toBeVisible()
  expect(screen.getByRole('button', { name: 'Show less' })).toHaveAttribute(
    'aria-expanded',
    'true'
  )
  await user.click(screen.getByRole('button', { name: 'Show less' }))
  expect(within(group).getAllByRole('listitem')).toHaveLength(10)
})

test('empty ranking displays the shared empty state without an expand control', () => {
  render(
    <ThemeProvider>
      <ChartRanking items={[]} label='Ranking' />
    </ThemeProvider>
  )
  expect(screen.getByText('No Data')).toBeVisible()
  expect(screen.queryByRole('listitem')).not.toBeInTheDocument()
  expect(
    screen.queryByRole('button', { name: 'View all' })
  ).not.toBeInTheDocument()
})
