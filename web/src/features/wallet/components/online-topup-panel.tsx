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
import { Loader2 } from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Skeleton } from '@/components/ui/skeleton'
import { formatLocalCurrencyAmount } from '@/lib/currency'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'

import { PAYMENT_TYPES } from '../constants'
import {
  calculatePresetPricing,
  formatPaymentAmount,
  getDiscountLabel,
  getLowestTopupAmount,
  getPaymentIcon,
  getPaymentMinimum,
} from '../lib'
import type {
  PaymentMethod,
  PresetAmount,
  TopupInfo,
  WaffoPayMethod,
} from '../types'

interface OnlineTopupPanelProps {
  topupInfo: TopupInfo | null
  presetAmounts: PresetAmount[]
  selectedPreset: number | null
  onSelectPreset: (preset: PresetAmount) => void
  topupAmount: number
  onTopupAmountChange: (amount: number) => void
  paymentAmount: number
  calculating: boolean
  paymentLoading: string | null
  priceRatio: number
  usdExchangeRate: number
  onPaymentMethodSelect: (method: PaymentMethod) => void
  onPaymentMethodChange?: (method: PaymentMethod) => void
  enableWaffoTopup?: boolean
  waffoPayMethods?: WaffoPayMethod[]
  onWaffoMethodSelect?: (method: WaffoPayMethod, index: number) => void
}

// Topup amounts are always whole US dollars of quota, whatever the display currency
const formatUsd = (amount: number) => `$${formatNumber(amount)}`

type MethodOption = {
  key: string
  name: string
  icon: ReactNode
  minTopup: number
  pay: () => void
  method: PaymentMethod
}

export function OnlineTopupPanel(props: OnlineTopupPanelProps) {
  const { t } = useTranslation()
  const [localAmount, setLocalAmount] = useState(props.topupAmount.toString())
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const customInputRef = useRef<HTMLInputElement>(null)
  const [focusCustom, setFocusCustom] = useState(false)
  const customActive = props.selectedPreset === null

  useEffect(() => {
    if (focusCustom && customActive) {
      customInputRef.current?.focus()
      customInputRef.current?.select()
      setFocusCustom(false)
    }
  }, [focusCustom, customActive])

  useEffect(() => {
    // Empty string must survive, otherwise the field can never be cleared
    setLocalAmount((prev) =>
      prev === '' && props.topupAmount === 0
        ? prev
        : props.topupAmount.toString()
    )
  }, [props.topupAmount])

  const minTopup = getLowestTopupAmount(props.topupInfo)
  const options: MethodOption[] = [
    ...(props.topupInfo?.pay_methods ?? []).map((method) => ({
      key: method.type,
      name: method.name,
      icon: getPaymentIcon(method.type, 'size-4', method.icon, method.name),
      minTopup: getPaymentMinimum(props.topupInfo, method),
      pay: () => props.onPaymentMethodSelect(method),
      method,
    })),
    ...(props.enableWaffoTopup && props.onWaffoMethodSelect
      ? (props.waffoPayMethods ?? []).map((method, index) => ({
          key: `waffo-${index}`,
          name: method.name,
          icon: method.icon ? (
            <img src={method.icon} alt='' className='size-4 object-contain' />
          ) : (
            getPaymentIcon('waffo')
          ),
          minTopup: getPaymentMinimum(props.topupInfo, {
            type: PAYMENT_TYPES.WAFFO,
          }),
          pay: () => props.onWaffoMethodSelect?.(method, index),
          method: {
            name: method.name,
            type: PAYMENT_TYPES.WAFFO,
            icon: method.icon,
          },
        }))
      : []),
  ]
  const firstAvailable = options.find(
    (option) => option.minTopup <= props.topupAmount
  )
  const selected =
    options.find((option) => option.key === selectedKey) ?? firstAvailable
  const belowMethodMin = !!selected && selected.minTopup > props.topupAmount
  const belowSiteMin = props.topupAmount < minTopup
  const discount = props.topupInfo?.discount?.[props.topupAmount] ?? 1
  const busy = !!props.paymentLoading
  // Epay methods charge in RMB (the site price is yuan per dollar); Stripe and
  // Waffo charge in their own configured currency, so they get no symbol
  const formatPay = (amount: number) =>
    formatPaymentAmount(amount, selected?.method.type)

  const changeAmount = (value: string) => {
    setLocalAmount(value)
    const amount = Number.parseInt(value) || 0
    if (amount >= 0) props.onTopupAmountChange(amount)
  }
  const chooseMethod = (key: string) => {
    setSelectedKey(key)
    const option = options.find((item) => item.key === key)
    if (option) props.onPaymentMethodChange?.(option.method)
  }

  let blockedReason = ''
  if (!selected) blockedReason = t('Choose a payment method')
  else if (belowSiteMin || belowMethodMin) {
    blockedReason = t('Minimum topup amount: {{amount}}', {
      amount: formatUsd(Math.max(minTopup, selected.minTopup)),
    })
  }

  return (
    <div className='space-y-6'>
      <fieldset className='space-y-2.5'>
        <legend className='text-muted-foreground mb-2.5 text-sm'>
          {t('Amount')}
        </legend>
        <div className='grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7'>
          {props.presetAmounts.map((preset) => {
            const presetDiscount =
              preset.discount || props.topupInfo?.discount?.[preset.value] || 1
            const pricing = calculatePresetPricing(
              preset.value,
              props.priceRatio,
              presetDiscount,
              props.usdExchangeRate
            )
            const active = props.selectedPreset === preset.value
            return (
              <button
                key={preset.value}
                type='button'
                aria-pressed={active}
                onClick={() => props.onSelectPreset(preset)}
                className={cn(
                  'bg-card hover:border-primary/50 focus-visible:ring-ring/50 relative flex min-h-[4.5rem] flex-col items-start justify-between rounded-lg border px-3 py-2.5 text-left outline-none focus-visible:ring-[3px]',
                  active && 'border-primary bg-primary/5 ring-primary/15 ring-2'
                )}
              >
                <span className='flex w-full items-baseline justify-between gap-1'>
                  <span className='text-xl font-semibold tracking-tight tabular-nums'>
                    {formatLocalCurrencyAmount(pricing.displayValue)}
                  </span>{' '}
                  {pricing.hasDiscount && (
                    <span className='text-success text-xs font-medium'>
                      {getDiscountLabel(presetDiscount, t)}
                    </span>
                  )}
                </span>{' '}
                <span className='text-muted-foreground text-xs tabular-nums'>
                  {pricing.hasDiscount && pricing.savedAmount > 0 ? (
                    <Trans
                      t={t}
                      i18nKey='Pay {{amount}} <savings>• Save {{saved}}</savings>'
                      values={{
                        amount: formatPay(pricing.actualPrice),
                        saved: formatPay(pricing.savedAmount),
                      }}
                      components={{
                        savings: <span className='text-success' />,
                      }}
                    />
                  ) : (
                    t('Pay {{amount}}', {
                      amount: formatPay(pricing.actualPrice),
                    })
                  )}
                </span>
              </button>
            )
          })}
          {customActive ? (
            <div className='border-primary bg-primary/5 ring-primary/15 col-span-2 flex min-h-[4.5rem] flex-col justify-between rounded-lg border px-3 py-2.5 ring-2 lg:col-span-1'>
              <Label
                htmlFor='topup-amount'
                className='text-muted-foreground text-xs font-normal'
              >
                {t('Custom Amount')}
              </Label>
              <div className='flex items-baseline gap-0.5'>
                <span
                  aria-hidden='true'
                  className='text-xl font-semibold tracking-tight'
                >
                  $
                </span>
                <input
                  ref={customInputRef}
                  id='topup-amount'
                  type='number'
                  inputMode='numeric'
                  value={localAmount}
                  onChange={(event) => changeAmount(event.target.value)}
                  min={minTopup}
                  placeholder={String(minTopup)}
                  aria-invalid={belowSiteMin}
                  aria-describedby='topup-amount-hint'
                  className='w-full min-w-0 [appearance:textfield] bg-transparent text-xl font-semibold tracking-tight tabular-nums outline-none placeholder:font-normal [&::-webkit-inner-spin-button]:appearance-none'
                />
              </div>
              <span
                id='topup-amount-hint'
                className={cn(
                  'text-xs tabular-nums',
                  belowSiteMin ? 'text-destructive' : 'text-muted-foreground'
                )}
              >
                {belowSiteMin
                  ? t('Minimum {{amount}}', { amount: formatUsd(minTopup) })
                  : t('Pay {{amount}}', {
                      amount: formatPay(
                        props.topupAmount * props.priceRatio * discount
                      ),
                    })}
              </span>
            </div>
          ) : (
            <button
              type='button'
              onClick={() => {
                props.onTopupAmountChange(props.topupAmount)
                setFocusCustom(true)
              }}
              className='bg-card hover:border-primary/50 focus-visible:ring-ring/50 col-span-2 flex min-h-[4.5rem] flex-col items-start justify-between rounded-lg border border-dashed px-3 py-2.5 text-left outline-none focus-visible:ring-[3px] lg:col-span-1'
            >
              <span className='text-xl font-semibold tracking-tight'>
                {t('Custom')}
              </span>{' '}
              <span className='text-muted-foreground text-xs tabular-nums'>
                {t('Minimum {{amount}}', { amount: formatUsd(minTopup) })}
              </span>
            </button>
          )}
        </div>
      </fieldset>

      <fieldset>
        <legend className='text-muted-foreground mb-2.5 text-sm'>
          {t('Payment Method')}
        </legend>
        {options.length === 0 ? (
          <Alert>
            <AlertDescription>
              {t('No payment methods available. Please contact administrator.')}
            </AlertDescription>
          </Alert>
        ) : (
          <RadioGroup
            value={selected?.key ?? ''}
            onValueChange={(value) => chooseMethod(String(value))}
            className='grid grid-cols-2 gap-2 sm:grid-cols-3'
          >
            {options.map((option) => {
              const tooLow = option.minTopup > props.topupAmount
              return (
                <Label
                  key={option.key}
                  htmlFor={`pay-method-${option.key}`}
                  className={cn(
                    'bg-card hover:border-primary/50 has-data-[checked]:border-primary has-data-[checked]:bg-primary/5 flex min-h-12 cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 font-normal',
                    tooLow && 'text-muted-foreground'
                  )}
                >
                  <RadioGroupItem
                    id={`pay-method-${option.key}`}
                    value={option.key}
                  />
                  <span aria-hidden='true' className='flex'>
                    {option.icon}
                  </span>
                  <span className='flex min-w-0 flex-col'>
                    <span className='truncate font-medium'>{option.name}</span>
                    {tooLow && (
                      <span className='text-xs'>
                        {t('Minimum:')} {formatUsd(option.minTopup)}
                      </span>
                    )}
                  </span>
                </Label>
              )
            })}
          </RadioGroup>
        )}
      </fieldset>

      {options.length > 0 && (
        <div className='flex flex-col gap-4 border-t border-dashed pt-5 sm:flex-row sm:items-end sm:justify-between'>
          <dl className='flex gap-8'>
            <div>
              <dt className='text-muted-foreground text-sm'>{t('Credited')}</dt>
              <dd className='mt-0.5 text-2xl font-semibold tracking-tight tabular-nums'>
                {formatLocalCurrencyAmount(
                  props.topupAmount * props.usdExchangeRate
                )}
              </dd>
            </div>
            <div>
              <dt className='text-muted-foreground text-sm'>
                {t('You pay')}
                {discount < 1 && (
                  <span className='text-success ml-2'>
                    {getDiscountLabel(discount, t)}
                  </span>
                )}
              </dt>
              <dd className='mt-0.5 text-2xl font-semibold tracking-tight tabular-nums'>
                {props.calculating ? (
                  <Skeleton className='mt-1 h-7 w-20' />
                ) : (
                  formatPay(props.paymentAmount)
                )}
              </dd>
            </div>
          </dl>
          <div className='flex flex-col gap-1.5 sm:items-end'>
            <Button
              size='lg'
              onClick={() => selected?.pay()}
              disabled={!!blockedReason || busy}
              aria-describedby={
                blockedReason ? 'topup-blocked-reason' : undefined
              }
              className='min-w-44'
            >
              {busy && <Loader2 className='animate-spin' />}
              {selected
                ? t('Pay with {{method}}', { method: selected.name })
                : t('Choose a payment method')}
            </Button>
            {blockedReason && selected && (
              <p
                id='topup-blocked-reason'
                className='text-muted-foreground text-xs'
              >
                {blockedReason}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
