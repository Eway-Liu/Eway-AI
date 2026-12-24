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

import { useDashboardChartTheme } from '@/features/dashboard/hooks/use-dashboard-chart-theme'

/** Chart colour of each series name; names past the palette share one grey. */
export function useSeriesColors(names: string[]): (name: string) => string {
  const { palette, other } = useDashboardChartTheme()
  return useMemo(() => {
    const colors = new Map(
      names.map((name, index) => [name, palette[index] ?? other])
    )
    return (name) => colors.get(name) ?? other
  }, [names, palette, other])
}
