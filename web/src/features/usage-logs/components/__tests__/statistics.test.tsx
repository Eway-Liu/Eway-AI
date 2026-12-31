import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'

import { formatLogQuota } from '@/lib/format'

import { CommonLogsStats } from '../common-logs-stats'

const requests = vi.hoisted(() => ({ getUserLogStats: vi.fn() }))
vi.mock('../../api', () => requests)
vi.mock('@tanstack/react-router', () => ({
  getRouteApi: () => ({ useSearch: () => ({}) }),
}))
vi.mock('../usage-logs-provider', () => ({
  useLogsViewScope: () => ({ isAdminView: false }),
  useUsageLogsContext: () => ({ sensitiveVisible: true }),
}))

let client: QueryClient
afterEach(() => client?.clear())

function renderStats() {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <CommonLogsStats />
    </QueryClientProvider>
  )
}

test('a failed statistics request shows unavailable instead of a zero charge', async () => {
  requests.getUserLogStats.mockRejectedValue(new Error('offline'))
  renderStats()
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Statistics unavailable'
  )
  expect(screen.queryByText('0')).not.toBeInTheDocument()
})

test('successful statistics distinguish selected deductions and last-minute rates', async () => {
  requests.getUserLogStats.mockResolvedValue({
    success: true,
    data: { quota: 0, rpm: 3, tpm: 17 },
  })
  renderStats()
  expect(await screen.findByText('Deducted (selected range)')).toBeVisible()
  expect(screen.getByText('RPM (last 60s)')).toBeVisible()
  expect(screen.getByText('TPM (last 60s)')).toBeVisible()
  expect(screen.getByText('17')).toBeVisible()
})

test('profit appears beside the rates only when the server sends it', async () => {
  requests.getUserLogStats.mockResolvedValue({
    success: true,
    data: { quota: 0, rpm: 3, tpm: 17, profit: 500000 },
  })
  renderStats()
  const label = await screen.findByText('Profit (selected range)')
  expect(label.parentElement).toHaveTextContent(formatLogQuota(500000))

  cleanup()
  requests.getUserLogStats.mockResolvedValue({
    success: true,
    data: { quota: 0, rpm: 3, tpm: 17 },
  })
  renderStats()
  expect(await screen.findByText('TPM (last 60s)')).toBeVisible()
  expect(screen.queryByText('Profit (selected range)')).not.toBeInTheDocument()
})
