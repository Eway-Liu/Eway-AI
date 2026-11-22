import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { GroupStatusPage } from '@/features/group-status'
import type { GroupStatusResponse } from '@/features/group-status/types'

function renderPage(groupCount?: number) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  if (groupCount !== undefined) {
    client.setQueryData<GroupStatusResponse>(['group-status', 24, false], {
      success: true,
      data: {
        window_start: 1_700_000_000 - 24 * 3600,
        window_end: 1_700_000_000,
        groups: Array.from({ length: groupCount }, (_, index) => ({
          group: `Fixture group ${index + 1}`,
          request_count: 0,
          success_count: 0,
          success_rate: null,
          series: [],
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
    expect(screen.getByText('auto')).toBeVisible()
    expect(screen.getByText('trial')).toBeVisible()
    expect(screen.getByText('Insufficient sample')).toBeVisible()
    expect(screen.getAllByLabelText(/no samples/).length).toBeGreaterThan(0)
    expect(screen.queryByText(/model-|gpt-|claude/i)).not.toBeInTheDocument()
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
    'keeps all %i groups and the footnote in the keyboard-accessible scroll pane',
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
      expect(pane).toContainElement(screen.getByText(/^Rates are calculated/))
    }
  )

  it('shows the empty state when no groups are available', () => {
    renderPage(0)

    expect(screen.getByText('No group history available')).toBeVisible()
    expect(screen.queryByRole('img', { name: /Hourly history for/ })).toBeNull()
  })
})
