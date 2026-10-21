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
import { VChart } from '@visactor/react-vchart'
import type { EventParamsDefinition, IVChart, ISpec } from '@visactor/vchart'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover'
import { VCHART_OPTION } from '@/lib/vchart'

import { useDashboardChartTheme } from '../../hooks/use-dashboard-chart-theme'
import { dashboardSeriesColor } from '../../lib/charts'
import type { DashboardChartDetail, ProcessedChartData } from '../../types'

interface DashboardTimeChartProps {
  spec: ProcessedChartData['spec_line']
  details: DashboardChartDetail[]
  label: string
}

// VChart supplies canvas hit-testing; the existing Popover supplies dismissal,
// focus and responsive positioning for the persistent detail view.
export const DashboardTimeChart = memo(function DashboardTimeChart(
  props: DashboardTimeChartProps
) {
  const { t } = useTranslation()
  const theme = useDashboardChartTheme()
  const instance = useRef<IVChart | null>(null)
  const host = useRef<HTMLDivElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const selectedRef = useRef<string | null>(null)
  const blocked = useRef<string | null>(null)
  const hoverKey = useRef<string | null>(null)
  const dimensionClicked = useRef(false)
  const [selected, setSelected] = useState<string | null>(null)
  const [expanded, setExpanded] = useState(false)
  const periods = useMemo(
    () => props.details.filter((detail) => !detail.future),
    [props.details]
  )
  const byTime = useMemo(
    () => new Map(periods.map((detail) => [detail.key, detail])),
    [periods]
  )
  const detail = selected ? byTime.get(selected) : undefined

  const close = useCallback(() => {
    blocked.current = selectedRef.current ?? hoverKey.current
    selectedRef.current = null
    setSelected(null)
    setExpanded(false)
    instance.current?.hideTooltip()
  }, [])
  const openPeriod = useCallback(
    (key: string) => {
      if (!byTime.has(key)) return
      if (selectedRef.current === key) {
        close()
        return
      }
      selectedRef.current = key
      blocked.current = key
      setSelected(key)
      setExpanded(false)
      instance.current?.hideTooltip()
    },
    [byTime, close]
  )

  const hideSuppressedTooltip = useCallback(() => {
    // VChart emits tooltipShow before its handler renders the tooltip.
    queueMicrotask(() => {
      if (selectedRef.current || blocked.current) {
        instance.current?.hideTooltip()
      }
    })
  }, [])

  useEffect(() => {
    close()
    blocked.current = null
    hoverKey.current = null
  }, [props.spec, props.details, theme, close])

  useEffect(() => {
    const dismiss = (event: Event) => {
      if (
        event.type === 'keydown' &&
        (event as KeyboardEvent).key !== 'Escape'
      ) {
        return
      }
      const wasSelected = selectedRef.current !== null
      if (
        event.type === 'scroll' &&
        popup.current?.contains(event.target as Node)
      ) {
        return
      }
      close()
      if (event.type === 'keydown' && wasSelected) trigger.current?.focus()
    }
    const outside = (event: PointerEvent) => {
      if (
        !host.current?.contains(event.target as Node) &&
        !popup.current?.contains(event.target as Node)
      ) {
        close()
      }
    }
    document.addEventListener('keydown', dismiss)
    document.addEventListener('scroll', dismiss, true)
    document.addEventListener('pointerdown', outside, true)
    window.addEventListener('blur', dismiss)
    return () => {
      document.removeEventListener('keydown', dismiss)
      document.removeEventListener('scroll', dismiss, true)
      document.removeEventListener('pointerdown', outside, true)
      window.removeEventListener('blur', dismiss)
      instance.current?.off('tooltipShow', hideSuppressedTooltip)
      instance.current?.hideTooltip()
      instance.current = null
    }
  }, [close, hideSuppressedTooltip])

  const spec = useMemo(() => {
    const specified = Object.fromEntries(
      Object.entries(props.spec.color?.specified ?? {}).map(([name, color]) => [
        name,
        color === '#8B8B84'
          ? theme.other
          : dashboardSeriesColor(name, theme.palette),
      ])
    )
    const axes = props.spec.axes?.map((axis: Record<string, unknown>) => ({
      ...axis,
      domainLine: { visible: false },
      tick: { visible: false },
      grid: {
        visible: axis.orient === 'left',
        style: { stroke: theme.grid, lineWidth: 1, lineDash: [3, 4] },
      },
      label: {
        ...(axis.label as object),
        style: { fill: theme.label, fontSize: 11, fontFamily: 'system-ui' },
        autoHide: true,
        autoRotate: false,
        minGap: 24,
      },
    }))
    return {
      ...props.spec,
      theme: theme.mode,
      padding: { top: 16, right: 20, bottom: 8, left: 12 },
      axes,
      color: props.spec.color
        ? { ...props.spec.color, specified }
        : [theme.palette[0]],
      tooltip: {
        ...props.spec.tooltip,
        trigger: 'hover',
        triggerOff: 'hover',
        lockAfterClick: false,
        enterable: false,
        transitionDuration: 0,
        throttleInterval: 16,
        className: 'dashboard-chart-tooltip',
        style: {
          panel: {
            backgroundColor: theme.panel,
            border: { color: theme.border, width: 1, radius: 8 },
            padding: 12,
          },
          titleLabel: {
            fontColor: theme.text,
            fontSize: 12,
            maxWidth: 300,
            multiLine: true,
          },
          keyLabel: { fontColor: theme.label, fontSize: 12, maxWidth: 190 },
          valueLabel: { fontColor: theme.text, fontSize: 12 },
        },
      },
      legends: {
        ...props.spec.legends,
        item: {
          label: {
            ...props.spec.legends?.item?.label,
            style: { fill: theme.label, fontSize: 11 },
          },
        },
      },
    } as ISpec
  }, [props.spec, theme])

  const handleDimensionClick = useCallback(
    (event: EventParamsDefinition['dimensionClick']) => {
      dimensionClicked.current = true
      const key = String(event.dimensionInfo?.[0]?.value ?? '')
      if (byTime.has(key)) openPeriod(key)
      else close()
    },
    [byTime, openPeriod, close]
  )
  const handleDimensionHover = useCallback(
    (event: EventParamsDefinition['dimensionHover']) => {
      const key =
        event.action === 'leave'
          ? null
          : String(event.dimensionInfo?.[0]?.value ?? '')
      if (key !== hoverKey.current) blocked.current = null
      hoverKey.current = key
      if (selectedRef.current || blocked.current) {
        instance.current?.hideTooltip()
      }
    },
    []
  )
  const handleReady = useCallback(
    (chart: IVChart) => {
      instance.current?.off('tooltipShow', hideSuppressedTooltip)
      instance.current = chart
      chart.on('tooltipShow', hideSuppressedTooltip)
    },
    [hideSuppressedTooltip]
  )
  const selectedIndex = periods.findIndex((period) => period.key === selected)
  const step = (offset: number) => {
    const period = periods[selectedIndex + offset]
    if (period) openPeriod(period.key)
  }

  return (
    <div ref={host} className='dashboard-chart'>
      <div
        className='h-[260px] sm:h-[330px]'
        role='img'
        aria-label={props.label}
        onPointerDownCapture={() => {
          dimensionClicked.current = false
        }}
        onClick={() => {
          if (!dimensionClicked.current) close()
        }}
        onPointerLeave={() => {
          hoverKey.current = null
          blocked.current = null
          instance.current?.hideTooltip()
        }}
      >
        <VChart
          key={props.spec.type}
          spec={spec}
          options={VCHART_OPTION}
          onReady={handleReady}
          onDimensionClick={handleDimensionClick}
          onDimensionHover={handleDimensionHover}
        />
      </div>
      <div className='flex items-center justify-between gap-2 px-4 pb-3'>
        <span className='text-muted-foreground text-[11px]'>
          {t('Click a period to inspect')}
        </span>
        <Popover
          open={Boolean(detail)}
          onOpenChange={(open, event) => {
            if (open) {
              const latest = periods.at(-1)
              if (latest) openPeriod(latest.key)
            } else if (
              event.reason === 'outside-press' &&
              host.current?.contains(event.event.target as Node)
            ) {
              event.cancel()
            } else close()
          }}
        >
          <PopoverTrigger
            render={
              <Button
                ref={trigger}
                variant='ghost'
                size='sm'
                disabled={periods.length === 0}
              />
            }
          >
            {t('View period data')}
          </PopoverTrigger>
          {detail && (
            <PopoverContent
              ref={popup}
              align='end'
              side='top'
              sideOffset={8}
              className='w-[min(380px,calc(100vw-24px))] max-w-full gap-3 p-4 duration-0 data-closed:animate-none data-open:animate-none'
              onKeyDown={(event) => {
                if (event.target instanceof HTMLSelectElement) return
                if (event.key === 'ArrowLeft') {
                  event.preventDefault()
                  step(-1)
                }
                if (event.key === 'ArrowRight') {
                  event.preventDefault()
                  step(1)
                }
              }}
            >
              <div className='flex items-start justify-between gap-2'>
                <PopoverTitle>{t('Period details')}</PopoverTitle>
                <Button
                  variant='ghost'
                  size='icon'
                  className='-mt-1 -mr-1 size-7'
                  aria-label={t('Close')}
                  onClick={close}
                >
                  <X />
                </Button>
              </div>
              <div className='flex items-center gap-1'>
                <Button
                  variant='ghost'
                  size='icon'
                  className='size-7'
                  aria-label={t('Previous period')}
                  disabled={selectedIndex <= 0}
                  onClick={() => step(-1)}
                >
                  <ChevronLeft />
                </Button>
                <NativeSelect
                  aria-label={t('Time period')}
                  value={detail.key}
                  className='min-w-0 flex-1'
                  size='sm'
                  onChange={(event) => openPeriod(event.target.value)}
                >
                  {periods.map((period) => (
                    <NativeSelectOption key={period.key} value={period.key}>
                      {period.key}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
                <Button
                  variant='ghost'
                  size='icon'
                  className='size-7'
                  aria-label={t('Next period')}
                  disabled={selectedIndex >= periods.length - 1}
                  onClick={() => step(1)}
                >
                  <ChevronRight />
                </Button>
              </div>
              <p className='text-muted-foreground text-xs leading-relaxed'>
                {detail.title}
              </p>
              <div className='flex items-baseline justify-between gap-3 border-b pb-3 text-sm font-medium'>
                <span>{detail.totalLabel}</span>
                <span className='tabular-nums'>{detail.totalDisplay}</span>
              </div>
              <ul className='max-h-56 space-y-2 overflow-y-auto text-xs'>
                {(expanded ? detail.items : detail.items.slice(0, 8)).map(
                  (item) => (
                    <li key={item.label} className='flex items-start gap-2'>
                      <span
                        className='mt-1 size-2 shrink-0 rounded-full'
                        style={{
                          backgroundColor: dashboardSeriesColor(
                            item.label,
                            theme.palette
                          ),
                        }}
                      />
                      <span className='min-w-0 flex-1 break-all'>
                        {item.label}
                      </span>
                      <span className='shrink-0 tabular-nums'>
                        {item.display}
                      </span>
                    </li>
                  )
                )}
              </ul>
              {detail.items.length > 8 && (
                <Button
                  variant='ghost'
                  size='sm'
                  aria-expanded={expanded}
                  onClick={() => setExpanded(!expanded)}
                >
                  {expanded ? t('Show less') : t('View all')}
                </Button>
              )}
            </PopoverContent>
          )}
        </Popover>
      </div>
    </div>
  )
})
