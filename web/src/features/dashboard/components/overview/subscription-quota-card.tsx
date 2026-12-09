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

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { Progress } from '@/components/ui/progress'
import { getSelfSubscriptionFull } from '@/features/subscriptions/api'
import { BillingPreferenceSelect } from '@/features/subscriptions/components/billing-preference-select'
import type { SelfSubscriptionData } from '@/features/subscriptions/types'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber, formatQuota } from '@/lib/format'
import { requireServerSuccess } from '@/lib/server-error-message'

const DAY_SECONDS = 86400

const PREFERENCE_HINTS: Record<string, string> = {
  subscription_first:
    'Usage is charged to subscription quota first, then the wallet.',
  wallet_first:
    'Usage is charged to the wallet first, then subscription quota.',
  subscription_only: 'Usage is charged to subscription quota only.',
  wallet_only: 'Usage is charged to the wallet only.',
}

/**
 * Subscription allowance, kept apart from the wallet balance: what is left
 * across active subscriptions, how much of it is used, and how long it lasts.
 * Renders nothing when the user has no active subscription.
 */
export function SubscriptionQuotaCard() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: ['subscription-self'],
    queryFn: async () =>
      requireServerSuccess(await getSelfSubscriptionFull()).data,
    meta: { errorToast: false },
  })

  const preference = query.data?.billing_preference || 'subscription_first'
  const nowSeconds = Math.floor(Date.now() / 1000)
  const active = (query.data?.subscriptions ?? [])
    .map((record) => record.subscription)
    .filter((sub) => sub.status === 'active' && sub.end_time > nowSeconds)
  if (active.length === 0) return null

  // amount_total 0 means the plan has no cap.
  const unlimited = active.some((sub) => sub.amount_total <= 0)
  const total = active.reduce((sum, sub) => sum + sub.amount_total, 0)
  const used = active.reduce((sum, sub) => sum + sub.amount_used, 0)
  const remaining = Math.max(total - used, 0)
  const usedPercent =
    total > 0 ? Math.min(Math.round((used / total) * 100), 100) : 0

  // Billing draws from the subscription that ends first, so that is the
  // validity worth showing.
  const endTime = Math.min(...active.map((sub) => sub.end_time))
  const daysLeft = Math.max(Math.ceil((endTime - nowSeconds) / DAY_SECONDS), 1)
  const endDate = new Date(endTime * 1000).toLocaleDateString(locale)

  return (
    <section
      className='bg-card overflow-hidden rounded-2xl border shadow-xs'
      aria-label={t('Subscription quota')}
    >
      <div className='grid gap-x-8 gap-y-5 p-4 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-end sm:p-6'>
        <div className='flex min-w-0 flex-col gap-3'>
          <h3 className='text-muted-foreground text-sm font-medium'>
            {t('Subscription quota')}
          </h3>
          <div className='text-3xl leading-none font-semibold tracking-tight tabular-nums sm:text-4xl'>
            {unlimited ? t('Unlimited') : formatQuota(remaining)}
          </div>
        </div>

        {!unlimited && (
          <Progress
            value={usedPercent}
            aria-label={t('Subscription quota used')}
            className='min-w-0 gap-2'
          >
            <div className='text-muted-foreground flex w-full justify-between text-xs'>
              <span>{t('Used')}</span>
              <span className='text-foreground font-medium tabular-nums'>
                {formatNumber(usedPercent, locale)}%
              </span>
            </div>
          </Progress>
        )}

        <div className='flex flex-col gap-1 sm:items-end'>
          <div className='text-sm font-medium tabular-nums'>
            {t('{{count}} days remaining', { count: daysLeft })}
          </div>
          <div className='text-muted-foreground text-xs tabular-nums'>
            {t('Valid until {{date}}', { date: endDate })}
          </div>
        </div>

        <div className='flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t pt-4 sm:col-span-3'>
          <p className='text-muted-foreground text-xs'>
            {t(
              PREFERENCE_HINTS[preference] ??
                PREFERENCE_HINTS.subscription_first
            )}
          </p>
          <BillingPreferenceSelect
            value={preference}
            hasActiveSubscription
            onChange={(next) =>
              queryClient.setQueryData<SelfSubscriptionData | undefined>(
                ['subscription-self'],
                (data) => data && { ...data, billing_preference: next }
              )
            }
          />
        </div>
      </div>
    </section>
  )
}
