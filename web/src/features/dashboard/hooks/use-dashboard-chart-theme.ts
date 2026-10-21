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
import { useMemo } from 'react'

import { useTheme } from '@/context/theme-provider'

import { DASHBOARD_SERIES_COLORS } from '../lib/charts'

export function useDashboardChartTheme() {
  const { resolvedTheme } = useTheme()
  return useMemo(() => {
    const css = getComputedStyle(document.documentElement)
    const token = (name: string, fallback: string) =>
      css.getPropertyValue(`--dashboard-chart-${name}`).trim() || fallback
    return {
      mode: resolvedTheme,
      palette: DASHBOARD_SERIES_COLORS.map((fallback, index) =>
        token(`series-${index + 1}`, fallback)
      ),
      other: token('other', '#8B8B84'),
      label: token('label', '#6D6A61'),
      grid: token('grid', '#E7E2D7'),
      panel: token('panel', '#FFFDF8'),
      text: token('text', '#292820'),
      border: token('border', '#DED7CA'),
    }
  }, [resolvedTheme])
}
