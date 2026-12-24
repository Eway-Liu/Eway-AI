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
import { useTranslation } from 'react-i18next'

import { getLobeIcon } from '@/lib/lobe-icon'

import { useSeriesColors } from '../hooks/use-series-colors'
import { formatShare, formatTokens } from '../lib/format'
import type { ModelHistorySeries, ModelRanking, RankingPeriod } from '../types'
import { ModelLink, VendorLink } from './entity-links'
import { GrowthText } from './growth-text'
import { RankCell, RankingTable } from './ranking-table'
import { SectionHeader } from './section-header'
import { StackedUsageChart } from './stacked-usage-chart'

const PERIOD_DESCRIPTIONS: Record<RankingPeriod, string> = {
  today: 'Hourly token usage by model across the last 24 hours',
  week: 'Weekly token usage by model across the past few weeks',
  month: 'Daily token usage by model across the past month',
  year: 'Weekly token usage by model across the past year',
}

type ModelsSectionProps = {
  history: ModelHistorySeries
  rows: ModelRanking[]
  period: RankingPeriod
}

/** Token use by model over time, with the ranked models below as its key. */
export function ModelsSection(props: ModelsSectionProps) {
  const { t } = useTranslation()
  const names = useMemo(
    () => props.history.models.map((model) => model.name),
    [props.history]
  )
  const points = useMemo(
    () =>
      props.history.points.map((point) => ({
        ts: point.ts,
        label: point.label,
        name: point.model,
        value: point.tokens,
      })),
    [props.history]
  )
  const colorOf = useSeriesColors(names)
  const totalTokens = props.rows.reduce((sum, row) => sum + row.total_tokens, 0)

  return (
    <section>
      <SectionHeader
        title={t('Top Models')}
        description={t(PERIOD_DESCRIPTIONS[props.period])}
      >
        <p className='text-muted-foreground shrink-0 text-xs'>
          <span className='text-foreground text-xl font-semibold tabular-nums'>
            {formatTokens(totalTokens)}
          </span>{' '}
          {t('tokens')}
        </p>
      </SectionHeader>
      <StackedUsageChart
        title={t('Top Models')}
        points={points}
        names={names}
        formatValue={formatTokens}
        showTotal
      />
      <div className='mt-4'>
        <RankingTable
          data={props.rows}
          getRowKey={(row) => row.model_name}
          emptyText={t('No models match the selected filters')}
          columns={[
            {
              id: 'rank',
              header: '#',
              className: 'w-14',
              cell: (row) => (
                <RankCell rank={row.rank} color={colorOf(row.model_name)} />
              ),
            },
            {
              id: 'model',
              header: t('Model'),
              cellClassName: 'whitespace-normal',
              cell: (row) => (
                <div className='flex min-w-0 items-center gap-2.5'>
                  <span aria-hidden className='shrink-0 max-sm:hidden'>
                    {getLobeIcon(row.vendor_icon, 18)}
                  </span>
                  <div className='min-w-0'>
                    <ModelLink
                      modelName={row.model_name}
                      className='font-medium'
                    />
                    <div className='text-xs sm:hidden'>
                      <VendorLink vendor={row.vendor} />
                    </div>
                  </div>
                </div>
              ),
            },
            {
              id: 'vendor',
              header: t('Provider'),
              className: 'max-sm:hidden',
              cellClassName: 'max-sm:hidden',
              cell: (row) => <VendorLink vendor={row.vendor} />,
            },
            {
              id: 'tokens',
              header: t('Tokens'),
              className: 'text-right',
              cellClassName: 'text-right font-medium',
              cell: (row) => formatTokens(row.total_tokens),
            },
            {
              id: 'share',
              header: t('Share'),
              className: 'text-right',
              cellClassName: 'text-right',
              cell: (row) => formatShare(row.share),
            },
            {
              id: 'growth',
              header: t('Usage change'),
              className: 'text-right max-sm:hidden',
              cellClassName: 'text-right max-sm:hidden',
              cell: (row) => (
                <GrowthText
                  value={row.growth_pct}
                  isNew={row.previous_rank === undefined}
                />
              ),
            },
          ]}
        />
      </div>
    </section>
  )
}
