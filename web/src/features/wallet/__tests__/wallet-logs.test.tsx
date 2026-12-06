import {
  focusManager,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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
it('groups secondary filters under Other while keeping specific row types', async () => {
  const user = userEvent.setup()
  const get = vi.spyOn(api, 'get').mockResolvedValue({
    data: {
      success: true,
      data: {
        items: [
          {
            id: 1,
            kind: 'signup_bonus',
            created_at: 100000,
            quota: 10,
            status: 'success',
          },
          {
            id: 2,
            kind: 'topup',
            created_at: 100001,
            quota: 20,
            status: 'success',
          },
          {
            id: 3,
            kind: 'refund',
            created_at: 100002,
            quota: 30,
            status: 'success',
          },
        ],
        has_more: false,
      },
    },
  })
  renderLogs()
  await user.click(screen.getByRole('combobox', { name: 'Type' }))
  expect(
    screen.getAllByRole('option').map((option) => option.textContent)
  ).toEqual([
    'All',
    'Online top-up',
    'Redemption code top-up',
    'Daily consumption',
    'Administrator adjustment',
    'Check-in reward',
    'Referral rebate',
    'Other balance changes',
  ])
  await user.click(
    screen.getByRole('option', { name: 'Other balance changes' })
  )
  expect(await screen.findByText('Sign-up bonus')).toBeVisible()
  expect(screen.getByRole('row', { name: /Online top-up/ })).toBeVisible()
  expect(screen.getByText('Refund')).toBeVisible()
  expect(get.mock.calls.at(-1)?.[1]).toMatchObject({
    params: { kind: 'other', page: 1 },
  })
})

it('filters online top-ups and only shows credits for successful payments', async () => {
  const user = userEvent.setup()
  const get = vi.spyOn(api, 'get').mockResolvedValue({
    data: {
      success: true,
      data: {
        items: [
          {
            id: 1,
            kind: 'topup',
            created_at: 100000,
            quota: 500000,
            payment_method: 'wxpay',
            trade_no: 'wechat-order',
            status: 'success',
            balance_after: 1500000,
          },
          {
            id: 2,
            kind: 'topup',
            created_at: 100001,
            quota: 500000,
            payment_method: 'alipay',
            trade_no: 'alipay-failed',
            status: 'failed',
          },
          {
            id: 3,
            kind: 'topup',
            created_at: 100002,
            quota: 500000,
            payment_method: 'alipay',
            trade_no: 'alipay-pending',
            status: 'pending',
          },
          {
            id: 4,
            kind: 'topup',
            created_at: 100003,
            quota: 500000,
            payment_method: 'alipay',
            trade_no: 'alipay-expired',
            status: 'expired',
          },
        ],
        has_more: false,
      },
    },
  })
  renderLogs()
  await user.click(screen.getByRole('combobox', { name: 'Type' }))
  await user.click(screen.getByRole('option', { name: 'Online top-up' }))
  const paid = within(await screen.findByRole('row', { name: /wechat-order/ }))
  expect(paid.getByRole('cell', { name: '+$1' })).toBeVisible()
  expect(paid.getByRole('cell', { name: '$3' })).toBeVisible()
  for (const order of [/alipay-failed/, /alipay-pending/, /alipay-expired/]) {
    const unpaid = within(screen.getByRole('row', { name: order }))
    expect(unpaid.getByRole('cell', { name: 'Failed' })).toBeVisible()
  }
  expect(get).toHaveBeenLastCalledWith(
    '/api/user/wallet/logs',
    expect.objectContaining({
      params: expect.objectContaining({ kind: 'topup' }),
    })
  )
})

it('fetches the recorded balance on return from a payment tab', async () => {
  const pending = {
    id: 1,
    kind: 'topup',
    created_at: 100000,
    quota: 500000,
    payment_method: 'alipay',
    trade_no: 'payment-order',
    status: 'pending',
  }
  vi.spyOn(api, 'get')
    .mockResolvedValueOnce({
      data: { success: true, data: { items: [pending], has_more: false } },
    })
    .mockResolvedValue({
      data: {
        success: true,
        data: {
          items: [{ ...pending, status: 'success', balance_after: 1500000 }],
          has_more: false,
        },
      },
    })
  const view = renderLogs()
  try {
    await screen.findByRole('cell', { name: 'Failed' })
    act(() => focusManager.setFocused(false))
    act(() => focusManager.setFocused(true))
    expect(await screen.findByRole('cell', { name: '$3' })).toBeVisible()
  } finally {
    view.unmount()
    focusManager.setFocused(undefined)
  }
})

it('loads the last 7 days on open and shows redemption records without exposing a code', async () => {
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
  expect(await screen.findAllByText('Code ID: 7')).toHaveLength(2)
  const params = get.mock.calls[0]?.[1]?.params as Record<string, string>
  expect(
    (Date.parse(params.end_date) - Date.parse(params.start_date)) / 86400000
  ).toBe(6)
  const amountHeader = screen.getByRole('columnheader', { name: 'Amount' })
  expect(amountHeader).toHaveClass('text-right')
  const amountIndex = [...(amountHeader.parentElement?.children ?? [])].indexOf(
    amountHeader
  )
  expect(screen.getAllByRole('row')[2].children[amountIndex]).toHaveClass(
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
  fireEvent.click(await screen.findByRole('button', { name: 'Retry' }))
  expect(await screen.findByText('No Data')).toBeVisible()
})
it('rejects custom ranges longer than 31 days without querying', async () => {
  const get = vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: { items: [], has_more: false } },
  })
  renderLogs()
  await screen.findByText('No Data')
  fireEvent.click(screen.getByRole('button', { name: 'Custom' }))
  fireEvent.change(screen.getByLabelText('Start date'), {
    target: { value: '2026-01-01' },
  })
  fireEvent.change(screen.getByLabelText('End date'), {
    target: { value: '2026-03-01' },
  })
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Choose a date range of up to 31 days'
  )
  expect(get).toHaveBeenCalledTimes(1)
})

it('requests the next page and resets pagination when the date range changes', async () => {
  const get = vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: { items: [], has_more: true } },
  })
  renderLogs()
  const next = await screen.findByRole('button', { name: 'Next page' })
  fireEvent.click(next)
  await screen.findByText('Page 2')
  expect(get.mock.calls.at(-1)?.[1]).toMatchObject({ params: { page: 2 } })
  fireEvent.click(screen.getByRole('button', { name: 'Last 30 days' }))
  await screen.findByText('Page 1')
  const params = get.mock.calls.at(-1)?.[1]?.params as Record<string, unknown>
  expect(params.page).toBe(1)
  expect(
    (Date.parse(String(params.end_date)) -
      Date.parse(String(params.start_date))) /
      86400000
  ).toBe(29)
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
  expect(screen.getByRole('button', { name: '近 7 天' })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  expect(screen.getByRole('combobox', { name: '类型' })).toBeVisible()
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
  expect(await screen.findByText('Administrator adjustment')).toBeVisible()
  expect(
    screen.getByRole('columnheader', { name: 'Balance after' })
  ).toBeVisible()
  expect(
    screen.queryByRole('columnheader', { name: 'Status' })
  ).not.toBeInTheDocument()
  expect(screen.getByText('$1.5')).toBeVisible()
})

it('shows referral rewards, historical amounts and subscription balance deductions', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({
    data: {
      success: true,
      data: {
        items: [
          {
            id: 1,
            kind: 'rebate',
            created_at: 100000,
            quota: 0,
            display_amount: '＄1.000000',
            status: 'success',
          },
          {
            id: 2,
            kind: 'signup_bonus',
            created_at: 100001,
            quota: 0,
            display_amount: '¥1.400000',
            status: 'success',
          },
          {
            id: 3,
            kind: 'subscription',
            created_at: 100002,
            quota: -250000,
            status: 'success',
          },
        ],
        has_more: false,
      },
    },
  })
  renderLogs()
  expect(await screen.findByText('Referral rebate')).toBeVisible()
  expect(screen.getByText('+＄1.000000')).toBeVisible()
  expect(screen.getByText('+¥1.400000')).toBeVisible()
  expect(screen.getByText('Subscription purchase')).toBeVisible()
  expect(screen.getByText('-$0.5')).toBeVisible()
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
  expect(await screen.findByText('Not settled')).toBeVisible()
  expect(screen.getByText('No snapshot')).toBeVisible()
})

it('groups entries by Beijing day with the all-day consumption row heading its day', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({
    data: {
      success: true,
      data: {
        items: [
          {
            id: 4,
            kind: 'redemption',
            created_at: 1764990000,
            quota: 500000,
            status: 'success',
            balance_after: 1000000,
          },
          {
            id: 0,
            kind: 'consumption',
            created_at: 1764950400,
            quota: 10,
            count: 3,
            balance_after: 500000,
          },
          {
            id: 5,
            kind: 'redemption',
            created_at: 1764900000,
            quota: 500000,
            status: 'success',
            balance_after: 500010,
          },
        ],
        has_more: false,
      },
    },
  })
  renderLogs()
  expect(await screen.findAllByText('All day')).toHaveLength(2)
  const days = screen
    .getAllByRole('row')
    .map((row) => row.querySelector('time')?.getAttribute('datetime'))
    .filter(Boolean)
  expect(days).toEqual(['2025-12-06', '2025-12-05'])
  const firstDayRows = screen.getAllByRole('row').slice(2, 4)
  expect(firstDayRows[0]).toHaveTextContent('Daily consumption')
  expect(firstDayRows[1]).toHaveTextContent('Redemption code top-up')
  expect(screen.getByRole('cell', { name: '$2' })).toBeVisible()
})
