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

import { EmptyState } from '@/components/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'

import { CONSUMPTION_DISTRIBUTION_CHART_OPTIONS } from '../../constants'
import type {
  ConsumptionDistributionChartType,
  ProcessedChartData,
} from '../../types'
import { DashboardTimeChart } from '../ui/dashboard-time-chart'

export function ConsumptionDistributionChart(props: {
  chartData: ProcessedChartData
  loading?: boolean
}) {
  const { t } = useTranslation()
  const [chartType, setChartType] =
    useState<ConsumptionDistributionChartType>('area')
  const label =
    chartType === 'bar' ? t('Model cost breakdown') : t('Total cost trend')
  let content = <EmptyState />
  if (props.loading) content = <Skeleton className='m-4 h-[300px]' />
  else if (props.chartData.hasData) {
    content = (
      <DashboardTimeChart
        spec={
          chartType === 'bar'
            ? props.chartData.spec_line
            : props.chartData.spec_area
        }
        details={props.chartData.quotaDetails}
        label={label}
      />
    )
  }
  return (
    <section
      className='bg-card overflow-hidden rounded-xl border'
      aria-label={t('Quota Distribution')}
    >
      <div className='flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 sm:px-5'>
        <div>
          <h3 className='text-sm font-semibold'>{t('Quota Distribution')}</h3>
          <p className='text-muted-foreground mt-1 text-xs'>
            {t('Total:')}{' '}
            <span className='text-foreground tabular-nums'>
              {props.chartData.totalQuotaDisplay}
            </span>
          </p>
        </div>
        <Tabs
          value={chartType}
          onValueChange={(value) =>
            setChartType(value as ConsumptionDistributionChartType)
          }
        >
          <TabsList aria-label={t('Quota Distribution')}>
            {CONSUMPTION_DISTRIBUTION_CHART_OPTIONS.map((option) => (
              <TabsTrigger
                key={option.value}
                value={option.value}
                className='px-3 text-xs'
              >
                {t(option.labelKey)}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>
      {content}
    </section>
  )
}
