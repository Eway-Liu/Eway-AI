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
export const RUNWAY_HORIZON_DAYS = 30
export const RUNWAY_CAUTION_DAYS = 3

export type RunwayHealth = 'healthy' | 'caution' | 'critical'

/** Label key and status colors for each runway health. */
export const RUNWAY_TONE: Record<
  RunwayHealth,
  { labelKey: string; dot: string; text: string }
> = {
  healthy: { labelKey: 'Healthy', dot: 'bg-success', text: 'text-success' },
  caution: { labelKey: 'Low balance', dot: 'bg-warning', text: 'text-warning' },
  critical: {
    labelKey: 'Balance depleted',
    dot: 'bg-destructive',
    text: 'text-destructive',
  },
}

/** Days the balance lasts at the given daily spend, or null when unknown. */
export function getRunwayDays(
  remainQuota: number,
  dailyUsage: number
): number | null {
  if (remainQuota <= 0 || dailyUsage <= 0) return null
  const days = remainQuota / dailyUsage
  return Number.isFinite(days) ? days : null
}

export function getRunwayHealth(
  remainQuota: number,
  dailyUsage: number
): RunwayHealth {
  if (remainQuota <= 0) return 'critical'
  const days = getRunwayDays(remainQuota, dailyUsage)
  if (days !== null && days < RUNWAY_CAUTION_DAYS) return 'caution'
  return 'healthy'
}
