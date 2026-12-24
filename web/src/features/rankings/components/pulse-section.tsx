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

import type { RankingMover } from '../types'
import { ModelLink, VendorLink } from './entity-links'
import { RankingTable } from './ranking-table'
import { SectionHeader } from './section-header'

type PulseSectionProps = {
  movers: RankingMover[]
  droppers: RankingMover[]
}

/** Models that gained or lost the most places since the previous period. */
export function PulseSection(props: PulseSectionProps) {
  const { t } = useTranslation()

  return (
    <div className='grid gap-10 lg:grid-cols-2'>
      <section>
        <SectionHeader
          title={t('Trending up')}
          description={t('Models climbing the leaderboard')}
        />
        <MoversTable
          rows={props.movers}
          emptyText={t('No notable climbers right now')}
        />
      </section>
      <section>
        <SectionHeader
          title={t('Trending down')}
          description={t('Models losing positions')}
        />
        <MoversTable
          rows={props.droppers}
          emptyText={t('No notable drops right now')}
        />
      </section>
    </div>
  )
}

function MoversTable(props: { rows: RankingMover[]; emptyText: string }) {
  const { t } = useTranslation()
  return (
    <RankingTable
      data={props.rows}
      getRowKey={(row) => row.model_name}
      emptyText={props.emptyText}
      columns={[
        {
          id: 'rank',
          header: '#',
          className: 'w-14',
          cellClassName: 'text-muted-foreground tabular-nums',
          cell: (row) => row.current_rank,
        },
        {
          id: 'model',
          header: t('Model'),
          cellClassName: 'whitespace-normal',
          cell: (row) => (
            <ModelLink modelName={row.model_name} className='font-medium' />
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
          id: 'delta',
          header: t('Rank change'),
          className: 'text-right',
          cellClassName: 'text-right font-medium tabular-nums',
          cell: (row) =>
            `${row.rank_delta > 0 ? '↑' : '↓'}${Math.abs(row.rank_delta)}`,
        },
      ]}
    />
  )
}
