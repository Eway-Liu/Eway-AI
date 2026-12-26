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
import { Share2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { IconBadge } from '@/components/ui/icon-badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { formatQuota } from '@/lib/format'

import type { UserWalletData } from '../types'

interface AffiliateRewardsCardProps {
  user: UserWalletData | null
  affiliateCode?: string
  affiliateLink: string
  onTransfer: () => void
  complianceConfirmed?: boolean
  loading?: boolean
}

export function AffiliateRewardsCard({
  user,
  affiliateCode,
  affiliateLink,
  onTransfer,
  complianceConfirmed = true,
  loading,
}: AffiliateRewardsCardProps) {
  const { t } = useTranslation()
  if (loading) {
    return (
      <Card
        data-card-hover='false'
        className='bg-muted/20 @container/affiliate py-0'
      >
        <CardContent className='grid min-w-0 gap-4 p-3 @sm/affiliate:p-4 @2xl/affiliate:grid-cols-[minmax(0,0.75fr)_minmax(0,1.25fr)] @6xl/affiliate:grid-cols-[minmax(0,1.2fr)_minmax(0,0.65fr)_minmax(0,1.4fr)] @6xl/affiliate:items-center'>
          <div className='min-w-0 @2xl/affiliate:col-span-2 @6xl/affiliate:col-span-1'>
            <Skeleton className='h-5 w-32' />
            <Skeleton className='mt-2 h-4 w-48 max-w-full' />
          </div>
          <Skeleton className='h-14 rounded-lg' />
          <Skeleton className='h-10 rounded-lg' />
        </CardContent>
      </Card>
    )
  }

  const hasRewards = (user?.aff_quota ?? 0) > 0

  return (
    <Card
      data-card-hover='false'
      className='bg-muted/20 @container/affiliate py-0'
    >
      <CardContent className='grid min-w-0 gap-4 p-3 @sm/affiliate:p-4 @2xl/affiliate:grid-cols-[minmax(0,0.75fr)_minmax(0,1.25fr)] @6xl/affiliate:grid-cols-[minmax(0,1.2fr)_minmax(0,0.65fr)_minmax(0,1.4fr)] @6xl/affiliate:items-center'>
        <div className='flex min-w-0 items-start gap-2.5 @2xl/affiliate:col-span-2 @6xl/affiliate:col-span-1'>
          <IconBadge tone='chart-3'>
            <Share2 />
          </IconBadge>
          <div className='min-w-0'>
            <div className='flex min-w-0 flex-wrap items-center gap-2'>
              <h3 className='text-sm font-semibold wrap-anywhere'>
                {t('Referral Program')}
              </h3>
              {typeof user?.invite_rebate_percent === 'number' && (
                <Badge
                  variant='secondary'
                  className='h-auto max-w-full shrink px-2 py-0.5 wrap-anywhere whitespace-normal'
                >
                  {user.invite_rebate_percent === 0
                    ? t('Rebates disabled')
                    : t('Current rebate rate: {{percent}}%', {
                        percent: user.invite_rebate_percent,
                      })}
                </Badge>
              )}
            </div>
            <p className='text-muted-foreground mt-1 text-xs leading-relaxed wrap-anywhere'>
              {t(
                'Earn rewards when invited users top up online or redeem codes. Rewards are credited directly to your balance.'
              )}
            </p>
          </div>
        </div>

        <div className='grid min-w-0 grid-cols-2 gap-2 text-center'>
          {[
            [t('Rewards Earned'), formatQuota(user?.aff_history_quota ?? 0)],
            [t('Invite Count'), String(user?.aff_count ?? 0)],
          ].map(([label, value]) => (
            <div key={label} className='min-w-0'>
              <div className='text-muted-foreground text-xs font-medium tracking-wider wrap-anywhere uppercase'>
                {label}
              </div>
              <div className='mt-0.5 text-sm font-semibold wrap-anywhere tabular-nums'>
                {value}
              </div>
            </div>
          ))}
        </div>

        <div className='grid min-w-0 gap-4'>
          {[
            ...(affiliateCode
              ? [
                  {
                    label: t('Invitation Code'),
                    value: affiliateCode,
                    copyLabel: t('Copy invitation code'),
                    id: 'referral-code',
                  },
                ]
              : []),
            {
              label: t('Your Referral Link'),
              value: affiliateLink,
              copyLabel: t('Copy referral link'),
              id: 'referral-link',
            },
          ].map(({ label, value, copyLabel, id }) => (
            <div key={id} className='grid min-w-0 gap-2'>
              <Label htmlFor={id}>{label}</Label>
              <div className='flex min-w-0 items-center gap-2'>
                <Input
                  id={id}
                  value={value}
                  readOnly
                  className='border-muted bg-background/70 h-10 min-w-0 flex-1 font-mono text-sm'
                />
                <CopyButton
                  value={value}
                  variant='outline'
                  className='bg-background size-10 shrink-0'
                  iconClassName='size-4'
                  tooltip={copyLabel}
                  aria-label={copyLabel}
                />
              </div>
            </div>
          ))}
          {hasRewards && (
            <Button
              onClick={onTransfer}
              disabled={!complianceConfirmed}
              className='h-auto min-h-9 w-full shrink-0 px-3 whitespace-normal @sm/affiliate:w-auto'
              size='sm'
            >
              {t('Transfer to Balance')}
            </Button>
          )}
        </div>
        {!complianceConfirmed ? (
          <p className='text-muted-foreground text-xs wrap-anywhere @2xl/affiliate:col-span-2 @6xl/affiliate:col-span-3'>
            {t(
              'Referral reward transfer is disabled until the administrator confirms compliance terms.'
            )}
          </p>
        ) : null}
      </CardContent>
    </Card>
  )
}
