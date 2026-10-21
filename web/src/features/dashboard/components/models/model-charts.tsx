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

import { MODEL_ANALYTICS_CHART_OPTIONS } from '../../constants'
import type { ModelAnalyticsChartTab, ProcessedChartData } from '../../types'
import { ChartRanking } from '../ui/chart-ranking'
import { DashboardTimeChart } from '../ui/dashboard-time-chart'

export function ModelCharts(props: {
  chartData: ProcessedChartData
  loading?: boolean
}) {
  const { t } = useTranslation()
  const [activeTab, setActiveTab] = useState<ModelAnalyticsChartTab>('trend')
  return (
    <section
      className='bg-card overflow-hidden rounded-xl border'
      aria-label={t('Model Call Analytics')}
    >
      <div className='flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 sm:px-5'>
        <div>
          <h3 className='text-sm font-semibold'>{t('Model Call Analytics')}</h3>
          <p className='text-muted-foreground mt-1 text-xs'>
            {t('Total:')}{' '}
            <span className='text-foreground tabular-nums'>
              {props.chartData.totalCountDisplay}
            </span>
          </p>
        </div>
        <Tabs
          value={activeTab}
          onValueChange={(value) =>
            setActiveTab(value as ModelAnalyticsChartTab)
          }
        >
          <TabsList aria-label={t('Model Call Analytics')}>
            {MODEL_ANALYTICS_CHART_OPTIONS.map((option) => (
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
      {props.loading ? (
        <Skeleton className='m-4 h-[300px]' />
      ) : (
        <>
          {activeTab === 'top' && (
            <ChartRanking
              items={props.chartData.modelRanking}
              label={t('Call Count Ranking')}
            />
          )}
          {activeTab === 'trend' &&
            (props.chartData.hasData ? (
              <DashboardTimeChart
                spec={props.chartData.spec_model_line}
                details={props.chartData.callDetails}
                label={t('Call Trend')}
              />
            ) : (
              <EmptyState />
            ))}
        </>
      )}
    </section>
  )
}
