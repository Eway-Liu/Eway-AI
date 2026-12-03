import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { GroupStatusPage } from '@/features/group-status'
import type {
  GroupStatusBucket,
  GroupStatusResponse,
} from '@/features/group-status/types'

const WINDOW_END = 1_700_000_000

function renderPage(groupCount?: number, series: GroupStatusBucket[] = []) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  if (groupCount !== undefined) {
    const requestCount = series.reduce(
      (sum, point) => sum + point.request_count,
      0
    )
    const successCount = series.reduce(
      (sum, point) => sum + point.success_count,
      0
    )
    client.setQueryData<GroupStatusResponse>(['group-status', 24, false], {
      success: true,
      data: {
        window_start: WINDOW_END - 24 * 3600,
        window_end: WINDOW_END,
        groups: Array.from({ length: groupCount }, (_, index) => ({
          group: `Fixture group ${index + 1}`,
          request_count: requestCount,
          success_count: successCount,
          success_rate: requestCount
            ? (successCount / requestCount) * 100
            : null,
          series,
        })),
      },
    })
  }
  return render(
    <QueryClientProvider client={client}>
      <GroupStatusPage demo={groupCount === undefined} />
    </QueryClientProvider>
  )
}

describe('group status page', () => {
  it('shows labeled demo group history without model-level details', async () => {
    renderPage()

    expect(await screen.findByRole('status')).toHaveTextContent('Demo data')
    expect(await screen.findByText('standard')).toBeVisible()
    expect(screen.getByText('premium')).toBeVisible()
    expect(screen.getByText('enterprise')).toBeVisible()
    expect(screen.getByText('trial')).toBeVisible()
    expect(screen.getAllByLabelText(/no samples/).length).toBeGreaterThan(0)
    expect(screen.queryByText(/model-|gpt-|claude/i)).not.toBeInTheDocument()
  })

  it.each([0, 1])(
    'dims the insufficient sample label for %i requests',
    (count) => {
      renderPage(
        1,
        count === 0
          ? []
          : [
              {
                ts: WINDOW_END,
                request_count: 1,
                success_count: 1,
                success_rate: 100,
              },
            ]
      )

      expect(screen.getByText('Insufficient sample')).toHaveClass(
        'text-muted-foreground',
        'opacity-90'
      )
    }
  )

  it('shows a measured group success rate after two requests', () => {
    renderPage(1, [
      { ts: WINDOW_END, request_count: 2, success_count: 1, success_rate: 50 },
    ])

    expect(screen.getByText('50.00%')).toHaveClass('tabular-nums')
    expect(screen.getByText('50.00%')).not.toHaveClass('opacity-90')
    expect(screen.queryByText('Insufficient sample')).not.toBeInTheDocument()
  })

  it('shows exactly 24 hourly buckets for each group', async () => {
    renderPage()

    expect(await screen.findByText('standard')).toBeVisible()
    expect(screen.getByText('Last 24 hours')).toBeVisible()
    expect(
      screen.queryByRole('button', { name: /days/ })
    ).not.toBeInTheDocument()
    expect(screen.getAllByLabelText(/UTC:/)).toHaveLength(96)
  })

  it.each([1, 32])(
    'keeps all %i groups in the keyboard-accessible scroll pane',
    (groupCount) => {
      renderPage(groupCount)

      const pane = screen.getByRole('main', { name: 'Group status' })
      expect(pane).toHaveAttribute('tabindex', '0')
      expect(pane).toHaveClass('overflow-y-auto')
      expect(
        screen.getAllByRole('img', { name: /Hourly history for/ })
      ).toHaveLength(groupCount)
      expect(pane).toContainElement(
        screen.getByText(`Fixture group ${groupCount}`)
      )
    }
  )

  it('shows the three history columns without the sampling footnote', () => {
    renderPage(1)

    expect(screen.getByText('Group')).toBeVisible()
    expect(screen.getByText('Hourly request success')).toBeVisible()
    expect(screen.getByText('Success rate')).toBeVisible()
    expect(screen.queryByText('Requests')).not.toBeInTheDocument()
    expect(screen.queryByText(/^Rates are calculated/)).not.toBeInTheDocument()
  })

  it('uses the requested hourly color boundaries and preserves gray for low samples', () => {
    renderPage(1, [
      {
        ts: WINDOW_END - 4 * 3600,
        request_count: 10,
        success_count: 9,
        success_rate: 90,
      },
      {
        ts: WINDOW_END - 3 * 3600,
        request_count: 100,
        success_count: 89,
        success_rate: 89,
      },
      {
        ts: WINDOW_END - 2 * 3600,
        request_count: 10,
        success_count: 7,
        success_rate: 70,
      },
      {
        ts: WINDOW_END - 3600,
        request_count: 100,
        success_count: 69,
        success_rate: 69,
      },
      { ts: WINDOW_END, request_count: 4, success_count: 4, success_rate: 100 },
    ])

    expect(screen.getByLabelText(/: 90\.00% success/)).toHaveClass(
      'bg-emerald-500'
    )
    expect(screen.getByLabelText(/: 89\.00% success/)).toHaveClass(
      'bg-amber-500'
    )
    expect(screen.getByLabelText(/: 70\.00% success/)).toHaveClass(
      'bg-amber-500'
    )
    expect(screen.getByLabelText(/: 69\.00% success/)).toHaveClass(
      'bg-rose-500'
    )
    expect(screen.getByLabelText('2023-11-14 22 UTC: no samples')).toHaveClass(
      'bg-muted'
    )
  })

  it('shows the empty state when no groups are available', () => {
    renderPage(0)

    expect(screen.getByText('No group history available')).toBeVisible()
    expect(screen.queryByRole('img', { name: /Hourly history for/ })).toBeNull()
  })
})
