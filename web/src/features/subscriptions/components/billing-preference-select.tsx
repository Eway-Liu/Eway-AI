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

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'

import { updateBillingPreference } from '../api'

const PREFERENCES = [
  { value: 'subscription_first', label: 'Subscription First', needsPlan: true },
  { value: 'wallet_first', label: 'Wallet First', needsPlan: false },
  { value: 'subscription_only', label: 'Subscription Only', needsPlan: true },
  { value: 'wallet_only', label: 'Wallet Only', needsPlan: false },
] as const

interface BillingPreferenceSelectProps {
  /** Saved preference: one of the four values above. */
  value: string
  /** Subscription-based choices are disabled while there is no active plan. */
  hasActiveSubscription: boolean
  /** Called with the preference the server saved. */
  onChange: (preference: string) => void
  className?: string
}

/**
 * Chooses where usage is charged: the subscription quota or the wallet
 * balance, and which one goes first. Saves immediately.
 */
export function BillingPreferenceSelect(props: BillingPreferenceSelectProps) {
  const { t } = useTranslation()
  const [saving, setSaving] = useState(false)
  const current = PREFERENCES.find((p) => p.value === props.value)

  const save = async (preference: string) => {
    if (preference === props.value) return
    setSaving(true)
    try {
      const res = await updateBillingPreference(preference)
      if (!res.success) {
        handleServerError(res, t('Update failed'))
        return
      }
      toast.success(t('Updated successfully'))
      props.onChange(res.data?.billing_preference || preference)
    } catch (error) {
      handleServerError(error, t('Request failed'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className={cn('flex items-center gap-2', props.className)}>
      <span className='text-muted-foreground shrink-0 text-xs'>
        {t('Charge usage to')}
      </span>
      <Select
        value={props.value}
        disabled={saving}
        onValueChange={(next) => next !== null && void save(next)}
      >
        <SelectTrigger
          className='h-8 min-w-36 text-xs'
          aria-label={t('Charge usage to')}
        >
          <SelectValue>{current ? t(current.label) : props.value}</SelectValue>
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          <SelectGroup>
            {PREFERENCES.map((p) => (
              <SelectItem
                key={p.value}
                value={p.value}
                disabled={p.needsPlan && !props.hasActiveSubscription}
              >
                {t(p.label)}
                {p.needsPlan && !props.hasActiveSubscription
                  ? ` (${t('No Active')})`
                  : ''}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </div>
  )
}
