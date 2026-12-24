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

import { useSeriesColors } from '../hooks/use-series-colors'
import { formatShare, formatTokens } from '../lib/format'
import type { RankingPeriod, VendorRanking, VendorShareSeries } from '../types'
import { VendorLink } from './entity-links'
import { GrowthText } from './growth-text'
import { RankCell, RankingTable } from './ranking-table'
import { SectionHeader } from './section-header'
import { StackedUsageChart } from './stacked-usage-chart'

const PERIOD_DESCRIPTIONS: Record<RankingPeriod, string> = {
  today: 'Token share by model author across the last 24 hours',
  week: 'Token share by model author across the past few weeks',
  month: 'Token share by model author across the past month',
  year: 'Token share by model author across the past year',
}

const MAX_VENDORS_IN_LIST = 12

const formatPercentTick = (value: number) => `${Math.round(value * 100)}%`

type MarketShareSectionProps = {
  history: VendorShareSeries
  rows: VendorRanking[]
  period: RankingPeriod
}

/** Each provider's slice of all tokens over time, beside the ranked providers. */
export function MarketShareSection(props: MarketShareSectionProps) {
  const { t } = useTranslation()
  const names = useMemo(
    () => props.history.vendors.map((vendor) => vendor.name),
    [props.history]
  )
  const points = useMemo(
    () =>
      props.history.points.map((point) => ({
        ts: point.ts,
        label: point.label,
        name: point.vendor,
        value: point.share,
      })),
    [props.history]
  )
  const colorOf = useSeriesColors(names)

  return (
    <section>
      <SectionHeader
        title={t('Market Share')}
        description={t(PERIOD_DESCRIPTIONS[props.period])}
      />
      <div className='grid items-start gap-x-10 gap-y-4 lg:grid-cols-2'>
        <div className='min-w-0'>
          <StackedUsageChart
            title={t('Market Share')}
            points={points}
            names={names}
            formatValue={formatShare}
            formatAxis={formatPercentTick}
            max={1}
          />
        </div>
        <RankingTable
          data={props.rows.slice(0, MAX_VENDORS_IN_LIST)}
          getRowKey={(row) => row.vendor}
          emptyText={t('No vendor data available')}
          columns={[
            {
              id: 'rank',
              header: '#',
              className: 'w-14',
              cell: (row) => (
                <RankCell rank={row.rank} color={colorOf(row.vendor)} />
              ),
            },
            {
              id: 'vendor',
              header: t('Provider'),
              cell: (row) => (
                <VendorLink
                  vendor={row.vendor}
                  className='text-foreground font-medium'
                />
              ),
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
                <GrowthText value={row.growth_pct} isNew={row.is_new} />
              ),
            },
          ]}
        />
      </div>
    </section>
  )
}
