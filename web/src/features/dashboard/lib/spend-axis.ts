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
import type { TFunction } from 'i18next'

import type { DashboardRangeSelection } from '../types'
import type { SpendBucket } from './spend-timeline'
import { DASHBOARD_TIMEZONE } from './time-range'

const DAY = 86400

/** Words under the chart's left and right edges for a range. */
export function spendAxisLabels(
  selection: DashboardRangeSelection,
  start: number,
  end: number,
  t: TFunction,
  locale: Intl.LocalesArgument
): { start: string; end: string } {
  if (selection.mode === 'preset') {
    if (selection.preset === 'last24h') {
      return { start: t('24h ago'), end: t('Now') }
    }
    if (selection.preset === 'today' || selection.preset === 'yesterday') {
      return { start: '00:00', end: '24:00' }
    }
  }
  const dateTime = new Intl.DateTimeFormat(locale, {
    timeZone: DASHBOARD_TIMEZONE,
    month: 'short',
    day: 'numeric',
    ...(selection.mode === 'custom' && { hour: '2-digit', minute: '2-digit' }),
  })
  return {
    start: dateTime.format(start * 1000),
    end: selection.mode === 'custom' ? dateTime.format(end * 1000) : t('Now'),
  }
}

/** The hover readout's name for one column. */
export function formatSpendBucket(
  bucket: SpendBucket,
  bucketSeconds: number,
  locale: Intl.LocalesArgument
): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: DASHBOARD_TIMEZONE,
    month: 'short',
    day: 'numeric',
    ...(bucketSeconds < DAY && { hour: '2-digit', minute: '2-digit' }),
  }).format(bucket.start * 1000)
}
