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
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import * as walletApi from '@/features/wallet/api'
import * as userApi from '@/lib/api'

import { Referrals } from '..'

const user = {
  id: 1,
  username: 'inviter',
  quota: 0,
  used_quota: 0,
  request_count: 0,
  aff_quota: 0,
  aff_history_quota: 500000,
  aff_count: 7,
  group: 'default',
  invite_rebate_percent: 5,
}
afterEach(() => vi.restoreAllMocks())

it('loads current rewards and invitation information without loading payment settings', async () => {
  vi.spyOn(userApi, 'getSelf').mockResolvedValue({ success: true, data: user })
  vi.spyOn(walletApi, 'getAffiliateCode').mockResolvedValue({
    success: true,
    data: 'abc123',
  })
  const paymentSettings = vi.spyOn(walletApi, 'getTopupInfo')
  render(<Referrals />)
  expect(
    await screen.findByRole('textbox', { name: 'Invitation Code' })
  ).toHaveValue('abc123')
  expect(
    screen.getByRole('textbox', { name: 'Your Referral Link' })
  ).toHaveAttribute('value', 'http://localhost:3000/sign-up?aff=abc123')
  expect(screen.getByText('Current rebate rate: 5%')).toBeVisible()
  expect(screen.getByText('7')).toBeVisible()
  expect(paymentSettings).not.toHaveBeenCalled()
})

it('offers retry when account information fails instead of showing zero rewards', async () => {
  vi.spyOn(userApi, 'getSelf')
    .mockRejectedValueOnce(new Error('Network unavailable'))
    .mockResolvedValue({ success: true, data: user })
  vi.spyOn(walletApi, 'getAffiliateCode').mockResolvedValue({
    success: true,
    data: 'abc123',
  })
  render(<Referrals />)
  fireEvent.click(await screen.findByRole('button', { name: 'Retry' }))
  await waitFor(() => expect(screen.getByText('Rewards Earned')).toBeVisible())
})

it('keeps historical transfers disabled when compliance is not confirmed', async () => {
  vi.spyOn(userApi, 'getSelf').mockResolvedValue({
    success: true,
    data: { ...user, aff_quota: 500000 },
  })
  vi.spyOn(walletApi, 'getAffiliateCode').mockResolvedValue({
    success: true,
    data: 'abc123',
  })
  vi.spyOn(walletApi, 'getTopupInfo').mockResolvedValue({
    success: true,
    data: { payment_compliance_confirmed: false },
  } as Awaited<ReturnType<typeof walletApi.getTopupInfo>>)
  render(<Referrals />)
  expect(
    await screen.findByRole('button', { name: 'Transfer to Balance' })
  ).toBeDisabled()
})

it('preserves access to historical transfers on the new page', async () => {
  vi.spyOn(userApi, 'getSelf').mockResolvedValue({
    success: true,
    data: { ...user, aff_quota: 500000 },
  })
  vi.spyOn(walletApi, 'getAffiliateCode').mockResolvedValue({
    success: true,
    data: 'abc123',
  })
  vi.spyOn(walletApi, 'getTopupInfo').mockResolvedValue({
    success: true,
    data: { payment_compliance_confirmed: true },
  } as Awaited<ReturnType<typeof walletApi.getTopupInfo>>)
  render(<Referrals />)
  fireEvent.click(
    await screen.findByRole('button', { name: 'Transfer to Balance' })
  )
  expect(
    await screen.findByRole('dialog', { name: 'Transfer Rewards' })
  ).toBeVisible()
})

it('retries a failed invitation request without offering an empty link to copy', async () => {
  vi.spyOn(userApi, 'getSelf').mockResolvedValue({ success: true, data: user })
  vi.spyOn(walletApi, 'getAffiliateCode')
    .mockRejectedValueOnce(new Error('Network unavailable'))
    .mockResolvedValue({ success: true, data: 'abc123' })
  render(<Referrals />)
  const retry = await screen.findByRole('button', { name: 'Retry' })
  expect(
    screen.queryByRole('button', { name: 'Copy referral link' })
  ).not.toBeInTheDocument()
  fireEvent.click(retry)
  expect(
    await screen.findByRole('textbox', { name: 'Invitation Code' })
  ).toHaveValue('abc123')
})
