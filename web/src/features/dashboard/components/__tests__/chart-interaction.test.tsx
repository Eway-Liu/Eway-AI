import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentProps } from 'react'
import { beforeEach, expect, test, vi } from 'vitest'

import { ThemeProvider } from '@/context/theme-provider'

import { processChartData } from '../../lib/charts'
import { DashboardTimeChart } from '../ui/dashboard-time-chart'

const { hideTooltip } = vi.hoisted(() => ({
  hideTooltip: vi.fn(() =>
    document.querySelector('[role="tooltip"]')?.remove()
  ),
}))
vi.mock('@visactor/react-vchart', async () => {
  const { useEffect, useRef } = await import('react')
  return {
    VChart: (props: {
      onReady: (chart: unknown) => void
      onDimensionClick: (event: unknown) => void
      onDimensionHover: (event: unknown) => void
    }) => {
      const onReady = props.onReady
      const listener = useRef(() => {})
      useEffect(
        () =>
          onReady({
            hideTooltip,
            on: (_event: string, callback: () => void) => {
              listener.current = callback
            },
            off: () => {
              listener.current = () => {}
            },
          }),
        [onReady]
      )
      return (
        <div>
          <button
            type='button'
            onClick={() =>
              props.onDimensionClick({
                dimensionInfo: [{ value: '2026-10-20 10:00' }],
              })
            }
          >
            Canvas first period
          </button>
          <button
            type='button'
            onClick={() =>
              props.onDimensionClick({
                dimensionInfo: [{ value: '2026-10-20 11:00' }],
              })
            }
          >
            Canvas second period
          </button>
          <button
            type='button'
            onClick={() => {
              listener.current()
              const tooltip = document.createElement('div')
              tooltip.setAttribute('role', 'tooltip')
              tooltip.textContent = 'Native preview'
              document.body.append(tooltip)
            }}
          >
            Delayed canvas tooltip
          </button>
        </div>
      )
    },
  }
})
beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'getAnimations', {
    configurable: true,
    value: () => [],
  })
})
const chart = processChartData(
  [
    {
      created_at: Date.parse('2026-10-20T10:00:00+08:00') / 1000,
      model_name: 'alpha',
      quota: 500000,
      count: 4,
    },
    {
      created_at: Date.parse('2026-10-20T11:00:00+08:00') / 1000,
      model_name: 'beta',
      quota: 1000000,
      count: 8,
    },
  ],
  'hour'
)
const props: ComponentProps<typeof DashboardTimeChart> = {
  spec: chart.spec_line,
  details: chart.quotaDetails,
  label: 'Cost',
}
function view() {
  return render(
    <ThemeProvider>
      <DashboardTimeChart {...props} />
    </ThemeProvider>
  )
}

test('clicking the same canvas period twice closes details and delayed tooltip cannot reopen them', async () => {
  view()
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'Canvas first period' }))
  expect(
    await screen.findByRole('dialog', { name: 'Period details' })
  ).toHaveTextContent('$1.0000')
  await user.click(screen.getByRole('button', { name: 'Canvas first period' }))
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  )
  hideTooltip.mockClear()
  await user.click(
    screen.getByRole('button', { name: 'Delayed canvas tooltip' })
  )
  expect(hideTooltip).toHaveBeenCalled()
  expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

test('fifty consecutive open and close cycles leave no period detail or delayed preview', async () => {
  view()
  const user = userEvent.setup()
  for (let index = 0; index < 50; index++) {
    const period =
      index % 2 === 0 ? 'Canvas first period' : 'Canvas second period'
    await user.click(screen.getByRole('button', { name: period }))
    expect(await screen.findByRole('dialog')).toBeVisible()
    await user.click(screen.getByRole('button', { name: period }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    )
    await user.click(
      screen.getByRole('button', { name: 'Delayed canvas tooltip' })
    )
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  }
})

test.each(['close button', 'Escape', 'outside', 'scroll'] as const)(
  '%s dismisses the selected period immediately',
  async (action) => {
    view()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'View period data' }))
    expect(await screen.findByRole('dialog')).toBeVisible()
    if (action === 'close button') {
      await user.click(screen.getByRole('button', { name: 'Close' }))
    }
    if (action === 'Escape') await user.keyboard('{Escape}')
    if (action === 'outside') fireEvent.pointerDown(document.body)
    if (action === 'scroll') fireEvent.scroll(document)
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    )
  }
)

test('keyboard period navigation changes the visible amount and respects the first and last boundaries', async () => {
  view()
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'View period data' }))
  const dialog = await screen.findByRole('dialog')
  expect(dialog).toHaveTextContent('$2.0000')
  expect(screen.getByRole('button', { name: 'Next period' })).toBeDisabled()
  await user.keyboard('{ArrowLeft}')
  expect(dialog).toHaveTextContent('$1.0000')
  expect(screen.getByRole('button', { name: 'Previous period' })).toBeDisabled()
  await user.selectOptions(
    screen.getByRole('combobox', { name: 'Time period' }),
    '2026-10-20 11:00'
  )
  expect(dialog).toHaveTextContent('$2.0000')
})

test('Escape preserves focus outside inactive charts', async () => {
  render(
    <ThemeProvider>
      <button type='button'>Other control</button>
      <DashboardTimeChart {...props} />
      <DashboardTimeChart {...props} />
    </ThemeProvider>
  )
  const user = userEvent.setup()
  const control = screen.getByRole('button', { name: 'Other control' })
  await user.click(control)
  await user.keyboard('{Escape}')
  expect(control).toHaveFocus()
})

test('receiving a new query snapshot clears a previously pinned detail', async () => {
  const result = view()
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'View period data' }))
  expect(await screen.findByRole('dialog')).toBeVisible()
  result.rerender(
    <ThemeProvider>
      <DashboardTimeChart {...props} details={[...props.details]} />
    </ThemeProvider>
  )
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  )
})

test('long period lists expand without changing the full period total', async () => {
  const many = processChartData(
    Array.from({ length: 10 }, (_, index) => ({
      created_at: Date.parse('2026-10-20T10:00:00+08:00') / 1000,
      model_name: `model-${index}`,
      quota: 500000,
      count: 1,
    })),
    'hour'
  )
  render(
    <ThemeProvider>
      <DashboardTimeChart
        {...props}
        details={many.quotaDetails}
        spec={many.spec_line}
      />
    </ThemeProvider>
  )
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'View period data' }))
  const dialog = await screen.findByRole('dialog')
  expect(dialog).toHaveTextContent('$10.0000')
  expect(within(dialog).getAllByRole('listitem')).toHaveLength(8)
  await user.click(within(dialog).getByRole('button', { name: 'View all' }))
  expect(within(dialog).getAllByRole('listitem')).toHaveLength(10)
  expect(dialog).toHaveTextContent('$10.0000')
})
