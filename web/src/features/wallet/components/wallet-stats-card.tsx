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
import { useTranslation } from 'react-i18next'

import { Skeleton } from '@/components/ui/skeleton'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber, formatQuota } from '@/lib/format'

import type { UserWalletData } from '../types'

interface WalletStatsCardProps {
  user: UserWalletData | null
  loading?: boolean
}

export function WalletStatsCard(props: WalletStatsCardProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)

  if (props.loading) {
    return (
      <section
        aria-busy='true'
        className='bg-card rounded-xl border px-4 py-5 sm:px-6 sm:py-6'
      >
        <Skeleton className='h-4 w-20' />
        <Skeleton className='mt-3 h-10 w-48' />
        <Skeleton className='mt-4 h-4 w-72 max-w-full' />
      </section>
    )
  }

  const balance = props.user?.quota ?? 0

  return (
    <section
      aria-labelledby='wallet-balance-label'
      className='bg-card rounded-xl border px-4 py-5 sm:px-6 sm:py-6'
    >
      <h2
        id='wallet-balance-label'
        className='text-muted-foreground text-sm font-medium'
      >
        {t('Current Balance')}
      </h2>
      <p
        key={balance}
        className='text-foreground motion-safe:animate-in motion-safe:fade-in mt-1 text-4xl leading-tight font-semibold tracking-tight break-all tabular-nums motion-safe:duration-500 sm:text-[2.75rem]'
      >
        {formatQuota(balance)}
      </p>
      <dl className='mt-5 flex flex-wrap gap-x-8 gap-y-3 border-t pt-4'>
        <div className='flex items-baseline gap-2'>
          <dt className='text-muted-foreground text-sm'>{t('Total spent')}</dt>
          <dd className='text-foreground text-[17px] font-medium tabular-nums'>
            {formatQuota(props.user?.used_quota ?? 0)}
          </dd>
        </div>
        <div className='flex items-baseline gap-2'>
          <dt className='text-muted-foreground text-sm'>{t('Total calls')}</dt>
          <dd className='text-foreground text-[17px] font-medium tabular-nums'>
            {formatNumber(props.user?.request_count ?? 0, locale)}
          </dd>
        </div>
      </dl>
    </section>
  )
}
