import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { buildDefaultDashboardFilters } from '../../lib/filters'
import { ModelsFilter } from '../models/models-filter-dialog'

const animations = Object.getOwnPropertyDescriptor(
  HTMLElement.prototype,
  'getAnimations'
)
beforeEach(() =>
  Object.defineProperty(HTMLElement.prototype, 'getAnimations', {
    configurable: true,
    value: () => [],
  })
)
afterEach(() => {
  if (animations) {
    Object.defineProperty(HTMLElement.prototype, 'getAnimations', animations)
  } else {
    Reflect.deleteProperty(HTMLElement.prototype, 'getAnimations')
  }
  localStorage.clear()
})

test('quick ranges use explicit semantic IDs and only apply when submitted', async () => {
  const onFilterChange = vi.fn()
  const user = userEvent.setup()
  render(
    <ModelsFilter
      currentFilters={buildDefaultDashboardFilters()}
      onFilterChange={onFilterChange}
      onReset={vi.fn()}
    />
  )
  await user.click(screen.getByRole('button', { name: 'Filter' }))
  for (const label of [
    'Last 24 hours',
    'Today',
    'Yesterday',
    'Last 7 days',
    'Last 14 days',
    'Last 29 days',
  ]) {
    expect(screen.getByRole('button', { name: label })).toBeVisible()
  }
  await user.click(screen.getByRole('button', { name: 'Last 24 hours' }))
  expect(screen.getByRole('button', { name: 'Last 24 hours' })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  expect(onFilterChange).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Apply Filters' }))
  expect(onFilterChange).toHaveBeenCalledWith(
    expect.objectContaining({
      range: { mode: 'preset', preset: 'last24h' },
      time_granularity: 'hour',
    })
  )
})

test('editing a time switches to custom mode and invalid bounds prevent applying', async () => {
  const onFilterChange = vi.fn()
  const user = userEvent.setup()
  render(
    <ModelsFilter
      currentFilters={buildDefaultDashboardFilters()}
      onFilterChange={onFilterChange}
      onReset={vi.fn()}
    />
  )
  await user.click(screen.getByRole('button', { name: 'Filter' }))
  const start = within(
    screen.getByRole('group', { name: 'Start Time' })
  ).getByLabelText('Time')
  fireEvent.change(start, { target: { value: '12:00:00' } })
  expect(screen.getByRole('button', { name: 'Today' })).toHaveAttribute(
    'aria-pressed',
    'false'
  )
  const end = within(screen.getByRole('group', { name: 'End Time' })).getByRole(
    'button',
    {
      name: 'Clear',
    }
  )
  await user.click(end)
  await user.click(screen.getByRole('button', { name: 'Apply Filters' }))
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Select a valid start and end time'
  )
  expect(onFilterChange).not.toHaveBeenCalled()
})

test('closing a draft discards changes and reset uses today instead of stored preferences', async () => {
  localStorage.setItem(
    'dashboard_models_chart_preferences',
    JSON.stringify({ defaultTimeRangeDays: 29, defaultTimeGranularity: 'week' })
  )
  const onFilterChange = vi.fn()
  const onReset = vi.fn()
  const user = userEvent.setup()
  render(
    <ModelsFilter
      currentFilters={buildDefaultDashboardFilters()}
      onFilterChange={onFilterChange}
      onReset={onReset}
    />
  )
  await user.click(screen.getByRole('button', { name: 'Filter' }))
  expect(screen.getByRole('button', { name: 'Today' })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await user.click(screen.getByRole('button', { name: 'Yesterday' }))
  await user.click(screen.getByRole('button', { name: 'Close' }))
  await user.click(screen.getByRole('button', { name: 'Filter' }))
  expect(screen.getByRole('button', { name: 'Today' })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await user.click(screen.getByRole('button', { name: 'Reset' }))
  expect(onReset).toHaveBeenCalledOnce()
  expect(onFilterChange).not.toHaveBeenCalled()
  localStorage.removeItem('dashboard_models_chart_preferences')
})
