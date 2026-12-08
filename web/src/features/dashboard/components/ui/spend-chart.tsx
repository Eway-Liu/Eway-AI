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
import { motion, useReducedMotion } from 'motion/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { formatNumber, formatQuota } from '@/lib/format'
import { cn } from '@/lib/utils'

import {
  RUNWAY_HORIZON_DAYS,
  RUNWAY_TONE,
  type RunwayHealth,
} from '../../lib/runway'
import type { SpendBucket, SpendTimeline } from '../../lib/spend-timeline'

export interface RunwayProjection {
  days: number | null
  label: string
  health: RunwayHealth
}

/**
 * Spend columns stacked by model or user, running from the start of the range up to
 * now, followed by how long the balance lasts at the same pace.
 */
export function SpendChart(props: {
  /** Accessible name, e.g. "Spend by model". */
  label: string
  timeline: SpendTimeline
  colorOf: (seriesKey: string) => string
  activeSeries: string | null
  runway: RunwayProjection | null
  startLabel: string
  endLabel: string
  formatBucket: (bucket: SpendBucket) => string
}) {
  const { t } = useTranslation()
  const shouldReduceMotion = useReducedMotion()
  const [activeIndex, setActiveIndex] = useState<number | null>(null)

  const buckets = props.timeline.buckets
  const peak = Math.max(...buckets.map((bucket) => bucket.quota), 0)
  const active = activeIndex === null ? null : buckets[activeIndex]
  const runway = props.runway
  const runwayTone = runway ? RUNWAY_TONE[runway.health] : null
  let projectionWidth = 100
  if (runway?.days != null) {
    projectionWidth = Math.max(
      4,
      Math.min(runway.days / RUNWAY_HORIZON_DAYS, 1) * 100
    )
  }

  return (
    <div className='flex min-w-0 flex-col gap-2'>
      <div className='flex h-36 items-end gap-3 sm:h-44'>
        <div
          role='img'
          aria-label={`${props.label}: ${formatQuota(props.timeline.totals.quota)}`}
          className='flex h-full min-w-0 flex-1 items-end gap-px sm:gap-[3px]'
          onMouseLeave={() => setActiveIndex(null)}
        >
          {buckets.map((bucket, index) => {
            const height = peak > 0 ? (bucket.quota / peak) * 100 : 0
            if (bucket.future) {
              // Later today: an empty slot, with a dashed edge where now is.
              return (
                <span
                  key={bucket.start}
                  data-testid='spend-future'
                  className={cn(
                    'border-border/70 bg-muted/25 flex h-full flex-1 items-end rounded-t-[3px]',
                    !buckets[index - 1]?.future && 'border-l border-dashed'
                  )}
                >
                  <span className='bg-border/40 h-[2px] w-full rounded-full' />
                </span>
              )
            }
            if (bucket.quota <= 0) {
              return (
                <span
                  key={bucket.start}
                  className={cn(
                    'bg-border h-[2px] flex-1 rounded-full',
                    index === activeIndex && 'bg-muted-foreground'
                  )}
                  onMouseEnter={() => setActiveIndex(index)}
                />
              )
            }
            return (
              <motion.span
                key={bucket.start}
                data-testid='spend-column'
                className={cn(
                  'flex min-h-[3px] flex-1 origin-bottom flex-col-reverse overflow-hidden rounded-t-[3px] transition-[filter]',
                  activeIndex !== null &&
                    index !== activeIndex &&
                    'brightness-75 saturate-50'
                )}
                style={{ height: `${height}%` }}
                initial={shouldReduceMotion ? false : { scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={{
                  duration: 0.4,
                  delay: index * 0.01,
                  ease: 'easeOut',
                }}
                onMouseEnter={() => setActiveIndex(index)}
              >
                {props.timeline.series.map((series) => {
                  const value = bucket.bySeries[series.key] ?? 0
                  if (value <= 0) return null
                  return (
                    <span
                      key={series.key}
                      className={cn(
                        'block w-full shrink-0 transition-opacity duration-200',
                        props.activeSeries !== null &&
                          props.activeSeries !== series.key &&
                          'opacity-15'
                      )}
                      style={{
                        height: `${(value / bucket.quota) * 100}%`,
                        backgroundColor: props.colorOf(series.key),
                      }}
                    />
                  )
                })}
              </motion.span>
            )
          })}
        </div>

        {runway && runwayTone && (
          <div className='border-border relative flex h-full w-[22%] max-w-44 min-w-20 shrink-0 flex-col justify-end border-l border-dashed pl-2'>
            <span
              className={cn(
                'mb-1.5 truncate text-xs font-medium tabular-nums',
                runway.days === null && runway.health !== 'critical'
                  ? 'text-muted-foreground'
                  : runwayTone.text
              )}
            >
              {runway.label}
            </span>
            {runway.health !== 'critical' && (
              <span
                className={cn(
                  'block border-b-2 border-dashed',
                  runway.days === null
                    ? 'border-border'
                    : `border-current ${runwayTone.text}`
                )}
                style={{ width: `${projectionWidth}%` }}
                aria-hidden='true'
              />
            )}
          </div>
        )}
      </div>

      <div className='text-muted-foreground flex gap-3 text-xs'>
        <span className='flex min-w-0 flex-1 items-baseline justify-between gap-2'>
          <span aria-hidden='true' className='shrink-0'>
            {props.startLabel}
          </span>
          <span
            className='min-w-0 truncate text-center tabular-nums'
            aria-live='polite'
          >
            {active && !active.future && (
              <>
                <span className='text-foreground font-medium'>
                  {props.formatBucket(active)}
                </span>
                {'  '}
                {formatQuota(active.quota)}
                {'  '}
                {t('Requests')} {formatNumber(active.count)}
              </>
            )}
          </span>
          <span aria-hidden='true' className='shrink-0'>
            {props.endLabel}
          </span>
        </span>
        {runway && (
          <span
            className='w-[22%] max-w-44 min-w-20 shrink-0 truncate pl-2'
            aria-hidden='true'
          >
            {t('Estimated days left')}
          </span>
        )}
      </div>
    </div>
  )
}
