import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { GroupStatusPage } from '@/features/group-status'

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  return render(
    <QueryClientProvider client={client}>
      <GroupStatusPage demo />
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
})
