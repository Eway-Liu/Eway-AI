/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createInstance } from 'i18next'
import { useState } from 'react'
import { beforeEach, expect, test, vi } from 'vitest'

import zhTW from '@/i18n/locales/zh-TW.json'
import zhCN from '@/i18n/locales/zh.json'
import { api } from '@/lib/api'

import { SettingsPageProvider } from '../../components/settings-page-context'
import { QuotaSettingsSection } from '../quota-settings-section'

function Fixture() {
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  return (
    <>
      <div ref={setContainer} />
      <SettingsPageProvider actionsContainer={container}>
        <QuotaSettingsSection
          defaultValues={{
            QuotaForNewUser: 0,
            InviteRebatePercent: 10,
            QuotaForInvitee: 0,
            TopUpLink: '',
            quota_setting: {
              enable_free_model_pre_consume: true,
              trust_quota_usd: 10,
              pre_consume_multiplier: 1,
            },
          }}
        />
      </SettingsPageProvider>
    </>
  )
}

async function renderSettings() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const router = createRouter({
    routeTree: createRootRoute({ component: Fixture }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
  return screen.findByRole('spinbutton', {
    name: 'Input pre-consume multiplier',
  })
}

beforeEach(() => {
  vi.spyOn(api, 'put').mockResolvedValue({ data: { success: true } })
})

test.each(['0.5', '1.5', '2.5', '0.0001'])(
  'typing multiplier %s preserves the decimal and saves its numeric value',
  async (value) => {
    const user = userEvent.setup()
    const input = await renderSettings()
    expect(input).toHaveValue(1)
    expect(
      screen.getByRole('spinbutton', {
        name: 'Wallet pre-consume bypass threshold (USD)',
      })
    ).toHaveValue(10)
    await user.clear(input)
    await user.type(input, value)
    await user.tab()
    expect(input).toHaveValue(Number(value))
    expect(input).toBeValid()
    await user.click(screen.getByRole('button', { name: 'Save Changes' }))
    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith('/api/option/', {
        key: 'quota_setting.pre_consume_multiplier',
        value: Number(value),
      })
    )
  }
)

test.each(['0', '-0.5', ''])(
  'invalid multiplier "%s" shows a field error and prevents saving',
  async (value) => {
    const input = await renderSettings()
    fireEvent.change(input, { target: { value } })
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))
    await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'true'))
    expect(screen.getByText('Must be greater than 0')).toBeInTheDocument()
    expect(api.put).not.toHaveBeenCalled()
  }
)

test('zero threshold disables bypass and saves as zero', async () => {
  await renderSettings()
  const input = screen.getByRole('spinbutton', {
    name: 'Wallet pre-consume bypass threshold (USD)',
  })
  fireEvent.change(input, { target: { value: '0' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))
  await waitFor(() =>
    expect(api.put).toHaveBeenCalledWith('/api/option/', {
      key: 'quota_setting.trust_quota_usd',
      value: 0,
    })
  )
})

test.each(['', '-1'])(
  'invalid threshold "%s" prevents saving',
  async (value) => {
    await renderSettings()
    const input = screen.getByRole('spinbutton', {
      name: 'Wallet pre-consume bypass threshold (USD)',
    })
    fireEvent.change(input, { target: { value } })
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))
    await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'true'))
    expect(api.put).not.toHaveBeenCalled()
  }
)

test.each(['0', '12.5', '100'])(
  'redemption referral rate %s saves the percentage directly',
  async (value) => {
    await renderSettings()
    const input = screen.getByRole('spinbutton', {
      name: 'Referral rebate (%)',
    })
    expect(input).toHaveValue(10)
    expect(
      screen.queryByRole('spinbutton', { name: 'Inviter Reward' })
    ).not.toBeInTheDocument()
    fireEvent.change(input, { target: { value } })
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))
    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith('/api/option/', {
        key: 'InviteRebatePercent',
        value: Number(value),
      })
    )
  }
)

test.each(['-1', '101'])(
  'out of range referral rate %s prevents saving',
  async (value) => {
    await renderSettings()
    const input = screen.getByRole('spinbutton', {
      name: 'Referral rebate (%)',
    })
    fireEvent.change(input, { target: { value } })
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))
    await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'true'))
    expect(api.put).not.toHaveBeenCalled()
  }
)

test.each([
  ['zhCN', zhCN, '邀请返点比例（%）'],
  ['zhTW', zhTW, '邀請回饋比例（%）'],
] as const)(
  'real %s locale loads referral settings, wallet copy and reward logs',
  async (language, resource, label) => {
    const instance = createInstance()
    await instance.init({
      lng: language,
      fallbackLng: false,
      nsSeparator: false,
      resources: { [language]: resource },
    })
    expect(instance.t('Referral rebate (%)')).toBe(label)
    for (const key of [
      'When an invited user tops up online or redeems a code, credit this percentage of the balance added directly to their inviter. 0 disables rebates. Rewards never trigger another rebate.',
      'Earn balance rebates when invited users redeem codes. Rebates are credited automatically; existing pending rewards can still be transferred.',
      'Referral rebate must be a number between 0 and 100',
      'Referral rebate {{quota}} from user {{user_id}} redeeming code ID {{id}} at {{percent}}%',
      'Referral rebate {{quota}} from user {{user_id}} topping up with order ID {{id}} at {{percent}}%',
    ]) {
      const translated = instance.t(key, {
        quota: '10',
        user_id: 3,
        id: 7,
        percent: 10,
      })
      expect(translated).toMatch(/[\u3400-\u9fff]/)
      expect(translated).not.toContain('Referral rebate')
    }
  }
)
