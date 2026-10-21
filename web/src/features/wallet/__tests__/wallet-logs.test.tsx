import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { WalletLogs } from '../components/wallet-logs'

beforeEach(async () => {
  vi.restoreAllMocks()
  const { default: i18n } = await import('i18next')
  const { initReactI18next } = await import('react-i18next')
  await i18n.use(initReactI18next).init({
    lng: 'en',
    fallbackLng: 'en',
    resources: { en: { translation: {} } },
  })
})
function renderLogs() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <WalletLogs />
    </QueryClientProvider>
  )
}
it('loads only when requested and shows redemption records without exposing a code', async () => {
  const get = vi.spyOn(api, 'get').mockResolvedValue({
    data: {
      success: true,
      data: {
        items: [
          {
            id: 7,
            kind: 'redemption',
            created_at: 100000,
            quota: 500000,
            count: 0,
            money: 0,
            status: 'success',
            trade_no: '',
            payment_method: '',
          },
        ],
        has_more: false,
      },
    },
  })
  renderLogs()
  expect(get).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Load wallet logs' }))
  expect(await screen.findByText('Code ID: 7')).toBeVisible()
  const amountHeader = screen.getByRole('columnheader', { name: 'Amount' })
  expect(amountHeader).toHaveClass('text-right')
  const amountIndex = [...(amountHeader.parentElement?.children ?? [])].indexOf(
    amountHeader
  )
  expect(screen.getAllByRole('row')[1].children[amountIndex]).toHaveClass(
    'text-right'
  )
  expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled()
})
it('shows an error with retry after a failed request', async () => {
  vi.spyOn(api, 'get')
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue({
      data: { success: true, data: { items: [], has_more: false } },
    })
  renderLogs()
  fireEvent.click(screen.getByRole('button', { name: 'Load wallet logs' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Retry' }))
  expect(await screen.findByText('No Data')).toBeVisible()
})
it('does not query while editing dates and rejects ranges longer than 31 days', async () => {
  const get = vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: { items: [], has_more: false } },
  })
  renderLogs()
  fireEvent.click(screen.getByRole('button', { name: 'Load wallet logs' }))
  await screen.findByText('No Data')
  fireEvent.change(screen.getByLabelText('Start date'), {
    target: { value: '2026-01-01' },
  })
  fireEvent.change(screen.getByLabelText('End date'), {
    target: { value: '2026-03-01' },
  })
  expect(get).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }))
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Choose a date range of up to 31 days'
  )
  expect(get).toHaveBeenCalledTimes(1)
})

it('requests the next page and resets pagination when new filters are applied', async () => {
  const get = vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: { items: [], has_more: true } },
  })
  renderLogs()
  fireEvent.click(screen.getByRole('button', { name: 'Load wallet logs' }))
  const next = await screen.findByRole('button', { name: 'Next page' })
  fireEvent.click(next)
  await screen.findByText('Page 2')
  expect(get.mock.calls.at(-1)?.[1]).toMatchObject({ params: { page: 2 } })
  fireEvent.change(screen.getByLabelText('Start date'), {
    target: { value: '2026-10-01' },
  })
  fireEvent.change(screen.getByLabelText('End date'), {
    target: { value: '2026-10-07' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }))
  await screen.findByText('Page 1')
  expect(get.mock.calls.at(-1)?.[1]).toMatchObject({
    params: { page: 1, start_date: '2026-10-01', end_date: '2026-10-07' },
  })
})

it('shows wallet log controls in Chinese when using the Chinese catalog', async () => {
  const { createInstance } = await import('i18next')
  const { I18nextProvider, initReactI18next } = await import('react-i18next')
  const zh = (await import('@/i18n/locales/zh.json')).default
  const i18n = createInstance()
  await i18n.use(initReactI18next).init({
    lng: 'zh',
    fallbackLng: false,
    nsSeparator: false,
    resources: { zh },
  })
  const client = new QueryClient()
  render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={client}>
        <WalletLogs />
      </QueryClientProvider>
    </I18nextProvider>
  )
  expect(screen.getByRole('button', { name: '加载钱包日志' })).toBeVisible()
  expect(screen.getByLabelText('开始日期')).toBeVisible()
  expect(screen.getByText('钱包日志')).toBeVisible()
})

it('replaces status with recorded post-adjustment balances and preserves sign', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({
    data: {
      success: true,
      data: {
        items: [
          {
            id: 9,
            kind: 'adjustment',
            created_at: 100000,
            quota: -250000,
            balance_after: 750000,
            count: 0,
            money: 0,
            status: 'success',
            trade_no: '',
            payment_method: '',
            adjustment_mode: 'subtract',
          },
        ],
        has_more: false,
      },
    },
  })
  renderLogs()
  fireEvent.click(screen.getByRole('button', { name: 'Load wallet logs' }))
  expect(await screen.findByText('Administrator adjustment')).toBeVisible()
  expect(
    screen.getByRole('columnheader', { name: 'Recorded balance' })
  ).toBeVisible()
  expect(
    screen.queryByRole('columnheader', { name: 'Status' })
  ).not.toBeInTheDocument()
  expect(screen.getByText('$1.5')).toBeVisible()
})
it('shows unsettled for today and unavailable for older days without snapshots', async () => {
  const now = Math.floor(Date.now() / 1000)
  vi.spyOn(api, 'get').mockResolvedValue({
    data: {
      success: true,
      data: {
        items: [
          { id: 0, kind: 'consumption', created_at: now, quota: 10, count: 1 },
          {
            id: 0,
            kind: 'consumption',
            created_at: 100000,
            quota: 10,
            count: 1,
          },
        ],
        has_more: false,
      },
    },
  })
  renderLogs()
  fireEvent.click(screen.getByRole('button', { name: 'Load wallet logs' }))
  expect(await screen.findByText('Not settled')).toBeVisible()
  expect(screen.getByText('No snapshot')).toBeVisible()
})
