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
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createInstance } from 'i18next'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { expect, it, vi } from 'vitest'

import zh from '@/i18n/locales/zh.json'

import { AffiliateRewardsCard } from '../affiliate-rewards-card'

const description =
  'Earn rewards when invited users top up online or redeem codes. Rewards are credited directly to your balance.'
const affiliateLink = `https://ewayai.fun/sign-up?aff=${'long-code'.repeat(30)}`

it('keeps the full explanation and adapts to the card width', () => {
  render(
    <AffiliateRewardsCard
      user={null}
      affiliateLink={affiliateLink}
      onTransfer={vi.fn()}
    />
  )
  const explanation = screen.getByText(description)
  expect(explanation.className).not.toMatch(/line-clamp|truncate/)
  expect(explanation.closest('[data-slot="card"]')).toHaveClass(
    '@container/affiliate'
  )
  expect(
    screen.getByRole('textbox', { name: 'Your Referral Link' })
  ).toHaveValue(affiliateLink)
})

it('preserves transfer controls and the compliance restriction', () => {
  const onTransfer = vi.fn()
  const user = {
    id: 1,
    username: 'inviter',
    quota: 0,
    used_quota: 0,
    request_count: 0,
    aff_quota: 100,
    aff_history_quota: 100,
    aff_count: 1,
    group: 'default',
  }
  const { rerender } = render(
    <AffiliateRewardsCard
      user={user}
      affiliateLink={affiliateLink}
      onTransfer={onTransfer}
    />
  )
  fireEvent.click(screen.getByRole('button', { name: 'Transfer to Balance' }))
  expect(onTransfer).toHaveBeenCalledOnce()
  rerender(
    <AffiliateRewardsCard
      user={user}
      affiliateLink={affiliateLink}
      onTransfer={onTransfer}
      complianceConfirmed={false}
    />
  )
  expect(
    screen.getByRole('button', { name: 'Transfer to Balance' })
  ).toBeDisabled()
  expect(
    screen.getByRole('button', { name: 'Copy referral link' })
  ).toBeEnabled()
})

it.each([5, 12.5, 0])('shows the current configured rebate rate %s', (rate) => {
  const user = {
    id: 1,
    username: 'inviter',
    quota: 0,
    used_quota: 0,
    request_count: 0,
    aff_quota: 0,
    aff_history_quota: 0,
    aff_count: 0,
    group: 'default',
    invite_rebate_percent: rate,
  }
  render(
    <AffiliateRewardsCard
      user={user}
      affiliateLink={affiliateLink}
      onTransfer={vi.fn()}
    />
  )
  expect(
    screen.getByText(
      rate === 0 ? 'Rebates disabled' : `Current rebate rate: ${rate}%`
    )
  ).toBeVisible()
})

it('translates the configured rate and updates the label when rewards are disabled', async () => {
  const i18n = createInstance()
  await i18n.use(initReactI18next).init({
    lng: 'zh',
    resources: { zh },
    interpolation: { escapeValue: false },
  })
  const user = {
    id: 1,
    username: 'inviter',
    quota: 0,
    used_quota: 0,
    request_count: 0,
    aff_quota: 0,
    aff_history_quota: 0,
    aff_count: 0,
    group: 'default',
    invite_rebate_percent: 12.5,
  }
  const { rerender } = render(
    <I18nextProvider i18n={i18n}>
      <AffiliateRewardsCard
        user={user}
        affiliateLink={affiliateLink}
        onTransfer={vi.fn()}
      />
    </I18nextProvider>
  )
  expect(screen.getByText('当前返现比例：12.5%')).toBeVisible()
  rerender(
    <I18nextProvider i18n={i18n}>
      <AffiliateRewardsCard
        user={{ ...user, invite_rebate_percent: 0 }}
        affiliateLink={affiliateLink}
        onTransfer={vi.fn()}
      />
    </I18nextProvider>
  )
  expect(screen.getByText('返现已关闭')).toBeVisible()
})

it('shows only earned rewards and invite count in the Chinese statistics', async () => {
  const i18n = createInstance()
  await i18n.use(initReactI18next).init({ lng: 'zh', resources: { zh } })
  render(
    <I18nextProvider i18n={i18n}>
      <AffiliateRewardsCard
        user={null}
        affiliateLink={affiliateLink}
        onTransfer={vi.fn()}
      />
    </I18nextProvider>
  )
  expect(screen.getByText('已得奖励')).toBeVisible()
  expect(screen.getByText('邀请数')).toBeVisible()
  expect(screen.queryByText('待确认')).not.toBeInTheDocument()
  expect(screen.queryByText('总收入')).not.toBeInTheDocument()
})

it('shows and separately copies the invitation code and the full invitation link', async () => {
  const i18n = createInstance()
  await i18n.use(initReactI18next).init({ lng: 'zh', resources: { zh } })
  const writeText = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  })
  render(
    <I18nextProvider i18n={i18n}>
      <AffiliateRewardsCard
        user={null}
        affiliateCode='code123'
        affiliateLink={affiliateLink}
        onTransfer={vi.fn()}
      />
    </I18nextProvider>
  )
  expect(screen.getByRole('textbox', { name: '邀请码' })).toHaveValue('code123')
  fireEvent.click(screen.getByRole('button', { name: '复制邀请码' }))
  await waitFor(() => expect(writeText).toHaveBeenCalledWith('code123'))
  fireEvent.click(screen.getByRole('button', { name: '复制推荐链接' }))
  await waitFor(() => expect(writeText).toHaveBeenCalledWith(affiliateLink))
})
