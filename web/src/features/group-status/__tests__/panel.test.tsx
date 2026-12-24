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
  avgTtftMs = 0,
  avgTps = 0,
  cacheRate: number | null = null
): GroupStatusBucket {
  return {
    ts: WINDOW_END - hoursAgo * 3600,
    request_count: requestCount,
    success_count: successCount,
    success_rate: requestCount ? (successCount / requestCount) * 100 : 0,
    avg_ttft_ms: avgTtftMs,
    avg_tps: avgTps,
    cache_rate: cacheRate,
  }
}

function renderPanel(
  groupCount: number,
  series: GroupStatusBucket[] = [],
  avgTtftMs = 0,
  avgTps = 0,
  cacheRate: number | null = null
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
        avg_ttft_ms: avgTtftMs,
        avg_tps: avgTps,
        cache_rate: cacheRate,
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
  it('shows the success rate, average TTFT, TPS and cache hit rate once a group has two requests', () => {
    renderPanel(1, [bucket(0, 2, 1, 1250, 42.5, 61.25)], 1250, 42.5, 61.25)

    expect(screen.getByText('50.00%')).toHaveClass('tabular-nums')
    expect(screen.getByText('1.25s')).toBeVisible()
    expect(screen.getByText('42.5 t/s')).toBeVisible()
    expect(screen.getByTitle('Cache hit rate')).toHaveTextContent('61.25%')
    // Each number is named by its column header and, in narrow containers, by
    // its own label.
    for (const label of [
      'Success rate',
      'Avg TTFT',
      'Avg TPS',
      'Cache hit rate',
    ]) {
      expect(screen.getAllByText(label)).toHaveLength(2)
    }
    expect(screen.queryByText('Average latency')).not.toBeInTheDocument()
    expect(screen.queryByText('Insufficient sample')).not.toBeInTheDocument()
  })

  it('shows a dash for TTFT, TPS and cache hit rate when the group has no such samples', () => {
    renderPanel(1, [bucket(0, 5, 5)])

    expect(screen.getByText('100.00%')).toBeVisible()
    expect(screen.getByTitle('Avg TTFT')).toHaveTextContent('—')
    expect(screen.getByTitle('Avg TPS')).toHaveTextContent('—')
    expect(screen.getByTitle('Cache hit rate')).toHaveTextContent('—')
  })

  it('shows a measured cache hit rate of zero as 0.00%, not as missing', () => {
    renderPanel(1, [bucket(0, 5, 5, 0, 0, 0)], 0, 0, 0)

    expect(screen.getByTitle('Cache hit rate')).toHaveTextContent('0.00%')
  })

  it.each([0, 1])(
    'dims the rate and hides the other numbers for an insufficient sample of %i requests',
    (count) => {
      renderPanel(
        1,
        count === 0 ? [] : [bucket(0, 1, 1, 900, 30, 40)],
        900,
        30,
        40
      )

      expect(screen.getByText('Insufficient sample')).toHaveClass(
        'text-muted-foreground',
        'opacity-90'
      )
      expect(screen.getAllByText('—')).toHaveLength(3)
      expect(screen.queryByText('900ms')).not.toBeInTheDocument()
      expect(screen.queryByText('30.0 t/s')).not.toBeInTheDocument()
      expect(screen.queryByText('40.00%')).not.toBeInTheDocument()
    }
  )

  it('draws 24 hourly blocks per group with every number in each sampled label', () => {
    renderPanel(2, [bucket(1, 10, 10, 640, 25, 72.5)], 640, 25, 72.5)

    expect(
      screen.getAllByRole('img', { name: /Hourly history for/ })
    ).toHaveLength(2)
    expect(screen.getAllByLabelText(/^\d{2}:\d{2}: /)).toHaveLength(48)
    expect(
      screen.getAllByLabelText(
        /: 100\.00% success, 640ms average TTFT, 25\.0 t\/s average TPS, 72\.50% cache hit rate/
      )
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
    renderPanel(1, [bucket(10, 10, 10, 500, 8)], 500, 8)

    expect(
      screen.getByLabelText(
        '20:00: 100.00% success, 500ms average TTFT, 8.00 t/s average TPS, — cache hit rate'
      )
    ).toHaveClass('bg-emerald-500')
    expect(screen.getByLabelText('06:00: no samples')).toBeInTheDocument()
    expect(screen.queryByLabelText(/UTC|2023/)).not.toBeInTheDocument()
    expect(screen.queryByText('Last 24 hours')).not.toBeInTheDocument()
  })

  it('explains what each block color means above the groups', () => {
    renderPanel(1, [bucket(0, 5, 5)])

    for (const label of ['≥ 90%', '70–90%', '< 70%', 'No samples']) {
      expect(screen.getByText(label)).toBeVisible()
    }
  })

  it('shows a one-line empty message when no groups are available', () => {
    renderPanel(0)

    expect(screen.getByText('No group history available')).toBeVisible()
    expect(screen.queryByRole('img', { name: /Hourly history for/ })).toBeNull()
  })
})
