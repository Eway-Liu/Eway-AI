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
import { CalendarDays } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { DateTimePicker } from '@/components/datetime-picker'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'

import { DASHBOARD_TIMEZONE, formatDashboardTime } from '../../lib/time-range'
import type { DashboardPreset, DashboardRangeSelection } from '../../types'

const RANGE_PRESETS: ReadonlyArray<{ value: DashboardPreset; label: string }> =
  [
    { value: 'last24h', label: 'Last 24 hours' },
    { value: 'today', label: 'Today' },
    { value: 'last7days', label: 'Last 7 days' },
    { value: 'last29days', label: 'Last 29 days' },
  ]

/**
 * Preset ranges as tabs plus a custom start/end picker. Times are Beijing
 * time, matching how usage is bucketed.
 */
export function SpendRangeControl(props: {
  value: DashboardRangeSelection
  onChange: (selection: DashboardRangeSelection) => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [draftStart, setDraftStart] = useState<Date | undefined>()
  const [draftEnd, setDraftEnd] = useState<Date | undefined>()
  const [error, setError] = useState('')
  const isCustom = props.value.mode === 'custom'

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      const now = Date.now()
      setDraftStart(
        props.value.mode === 'custom'
          ? props.value.start
          : new Date(now - 7 * 24 * 3600 * 1000)
      )
      setDraftEnd(
        props.value.mode === 'custom' ? props.value.end : new Date(now)
      )
      setError('')
    }
    setOpen(nextOpen)
  }

  const apply = () => {
    if (!draftStart || !draftEnd || draftEnd <= draftStart) {
      setError(t('End time must be after start time'))
      return
    }
    props.onChange({ mode: 'custom', start: draftStart, end: draftEnd })
    setOpen(false)
  }

  let customLabel = t('Custom')
  if (props.value.mode === 'custom') {
    const startSeconds = Math.floor(props.value.start.getTime() / 1000)
    const endSeconds = Math.floor(props.value.end.getTime() / 1000)
    customLabel = `${formatDashboardTime(startSeconds, 'MM/DD HH:mm')} – ${formatDashboardTime(endSeconds, 'MM/DD HH:mm')}`
  }

  return (
    <div className='bg-muted text-muted-foreground inline-flex h-8 w-fit max-w-full items-center rounded-lg p-[3px]'>
      <Tabs
        value={props.value.mode === 'preset' ? props.value.preset : null}
        onValueChange={(value) =>
          props.onChange({ mode: 'preset', preset: value as DashboardPreset })
        }
      >
        <TabsList
          aria-label={t('Time range')}
          className='h-full bg-transparent p-0'
        >
          {RANGE_PRESETS.map((option) => (
            <TabsTrigger
              key={option.value}
              value={option.value}
              className='px-2.5 text-xs'
            >
              {t(option.label)}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      <Popover open={open} onOpenChange={handleOpenChange}>
        <PopoverTrigger
          render={
            <button
              type='button'
              aria-pressed={isCustom}
              className={cn(
                'text-foreground/60 hover:text-foreground focus-visible:ring-ring/50 dark:text-muted-foreground dark:hover:text-foreground inline-flex h-full items-center gap-1 rounded-md border border-transparent px-2.5 text-xs font-medium whitespace-nowrap tabular-nums transition-all outline-none focus-visible:ring-[3px] [&_svg]:size-3.5 [&_svg]:shrink-0',
                isCustom &&
                  'bg-background text-foreground dark:border-input dark:bg-input/30 dark:text-foreground shadow-sm'
              )}
            />
          }
        >
          <CalendarDays aria-hidden='true' />
          {customLabel}
        </PopoverTrigger>
        <PopoverContent align='end' className='w-80'>
          <div className='grid gap-3'>
            <div className='grid gap-1.5'>
              <Label htmlFor='spend-range-start'>{t('Start Time')}</Label>
              <DateTimePicker
                id='spend-range-start'
                timeZone={DASHBOARD_TIMEZONE}
                value={draftStart}
                onChange={setDraftStart}
              />
            </div>
            <div className='grid gap-1.5'>
              <Label htmlFor='spend-range-end'>{t('End Time')}</Label>
              <DateTimePicker
                id='spend-range-end'
                timeZone={DASHBOARD_TIMEZONE}
                value={draftEnd}
                onChange={setDraftEnd}
              />
            </div>
            <p className='text-muted-foreground text-xs'>
              {t('All times are Beijing time.')}
            </p>
            {error && (
              <p role='alert' className='text-destructive text-xs'>
                {error}
              </p>
            )}
            <Button size='sm' onClick={apply}>
              {t('Apply')}
            </Button>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  )
}
