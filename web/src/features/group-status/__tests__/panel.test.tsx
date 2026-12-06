import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { GroupStatusPanel } from '@/features/group-status'
import type {
  GroupStatusBucket,
  GroupStatusResponse,
} from '@/features/group-status/types'

const WINDOW_END = 1_700_000_000

function bucket(
  hoursAgo: number,
  requestCount: number,
  successCount: number,
  avgLatencyMs = 0
): GroupStatusBucket {
  return {
    ts: WINDOW_END - hoursAgo * 3600,
    request_count: requestCount,
    success_count: successCount,
    success_rate: requestCount ? (successCount / requestCount) * 100 : 0,
    avg_latency_ms: avgLatencyMs,
  }
}

function renderPanel(
  groupCount: number,
  series: GroupStatusBucket[] = [],
  avgLatencyMs = 0
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  const requestCount = series.reduce((sum, p) => sum + p.request_count, 0)
  const successCount = series.reduce((sum, p) => sum + p.success_count, 0)
  client.setQueryData<GroupStatusResponse>(['group-status', 24], {
    success: true,
    data: {
      window_start: WINDOW_END - 24 * 3600,
      window_end: WINDOW_END,
      groups: Array.from({ length: groupCount }, (_, index) => ({
        group: `Fixture group ${index + 1}`,
        request_count: requestCount,
        success_count: successCount,
        success_rate: requestCount ? (successCount / requestCount) * 100 : null,
        avg_latency_ms: avgLatencyMs,
        series,
      })),
    },
  })
  return render(
    <QueryClientProvider client={client}>
      <GroupStatusPanel />
    </QueryClientProvider>
  )
}

afterEach(cleanup)

describe('group status panel', () => {
  it('shows the success rate and average latency once a group has two requests', () => {
    renderPanel(1, [bucket(0, 2, 1, 1250)], 1250)

    expect(screen.getByText('50.00%')).toHaveClass('tabular-nums')
    expect(screen.getByText('1.25s')).toBeVisible()
    expect(screen.getByText('Average latency')).toBeInTheDocument()
    expect(screen.queryByText('Insufficient sample')).not.toBeInTheDocument()
  })

  it.each([0, 1])(
    'dims the rate and hides latency for an insufficient sample of %i requests',
    (count) => {
      renderPanel(1, count === 0 ? [] : [bucket(0, 1, 1, 900)], 900)

      expect(screen.getByText('Insufficient sample')).toHaveClass(
        'text-muted-foreground',
        'opacity-90'
      )
      expect(screen.getByText('—')).toBeVisible()
      expect(screen.queryByText('900ms')).not.toBeInTheDocument()
    }
  )

  it('draws 24 hourly blocks per group with latency in each sampled label', () => {
    renderPanel(2, [bucket(1, 10, 10, 640)], 640)

    expect(
      screen.getAllByRole('img', { name: /Hourly history for/ })
    ).toHaveLength(2)
    expect(screen.getAllByLabelText(/^\d{2}:\d{2}: /)).toHaveLength(48)
    expect(
      screen.getAllByLabelText(/: 100\.00% success from 10 requests, 640ms/)
    ).toHaveLength(2)
  })

  it('keeps the hourly color boundaries and gray for low samples', () => {
    renderPanel(1, [
      bucket(4, 10, 9),
      bucket(3, 100, 89),
      bucket(2, 10, 7),
      bucket(1, 100, 69),
      bucket(0, 4, 4),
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
    expect(screen.getByLabelText('06:00: no samples')).toHaveClass('bg-muted')
  })

  it('labels blocks with the UTC+8 hour on a 24-hour clock and no date', () => {
    // WINDOW_END is 22:13 UTC; ten hours earlier is the 12:00 UTC bucket.
    renderPanel(1, [bucket(10, 10, 10, 500)], 500)

    expect(
      screen.getByLabelText(
        '20:00: 100.00% success from 10 requests, 500ms average latency'
      )
    ).toHaveClass('bg-emerald-500')
    expect(screen.getByLabelText('06:00: no samples')).toBeInTheDocument()
    expect(screen.queryByLabelText(/UTC|2023/)).not.toBeInTheDocument()
    expect(screen.queryByText('Last 24 hours')).not.toBeInTheDocument()
  })

  it('shows a one-line empty message when no groups are available', () => {
    renderPanel(0)

    expect(screen.getByText('No group history available')).toBeVisible()
    expect(screen.queryByRole('img', { name: /Hourly history for/ })).toBeNull()
  })
})
