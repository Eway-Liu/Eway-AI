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

import { cn } from '@/lib/utils'

/** An arrow and an amount: red for up, green for down, grey for no change. */
export function ChangeText(props: { value: number; amount: string }) {
  const up = props.value > 0
  const down = props.value < 0
  return (
    <span
      className={cn(
        'text-muted-foreground tabular-nums',
        up && 'text-destructive',
        down && 'text-success'
      )}
    >
      {up && '↑'}
      {down && '↓'}
      {props.amount}
    </span>
  )
}

/**
 * Period-over-period change in percent as `↑303%`, `↓12.4%`, or `0%`. An entry
 * with no usage in the previous period has no percent, so it reads as new.
 */
export function GrowthText(props: { value: number; isNew: boolean }) {
  const { t } = useTranslation()
  if (props.isNew) {
    return <span className='text-destructive'>{t('New entry')}</span>
  }
  const value = Number.isFinite(props.value) ? props.value : 0
  const size = Math.abs(value)
  const digits = size === 0 || size >= 100 ? 0 : 1
  return <ChangeText value={value} amount={`${size.toFixed(digits)}%`} />
}
