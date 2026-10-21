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
import { Filter, RotateCcw, Calendar, Search } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { DateTimePicker } from '@/components/datetime-picker'
import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  TIME_GRANULARITY_OPTIONS,
  TIME_RANGE_PRESETS,
} from '@/features/dashboard/constants'
import type {
  DashboardFilters,
  DashboardPreset,
} from '@/features/dashboard/types'
import type { TimeGranularity } from '@/lib/time'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

import {
  getDashboardBuckets,
  resolveDashboardFiltersRange,
  resolveDashboardRange,
} from '../../lib/time-range'

interface ModelsFilterProps {
  showUsername?: boolean
  // The filters currently applied to the dashboard. The dialog edits a copy of
  // these so reopening it never discards a manually picked range.
  currentFilters: DashboardFilters
  onFilterChange: (filters: DashboardFilters) => void
  onReset: () => void
  titleKey?: string
  descriptionKey?: string
}

/**
 * Section divider component for better visual organization
 */
const SectionDivider = ({ label }: { label: string }) => (
  <div className='relative'>
    <div className='absolute inset-0 flex items-center'>
      <span className='w-full border-t' />
    </div>
    <div className='relative flex justify-center text-xs uppercase'>
      <span className='bg-background text-muted-foreground px-2'>{label}</span>
    </div>
  </div>
)

export function ModelsFilter(props: ModelsFilterProps) {
  const { t } = useTranslation()
  // 使用已缓存的用户数据，避免重复调用 API
  const user = useAuthStore((state) => state.auth.user)
  const isAdmin = user?.role && user.role >= 10

  const [open, setOpen] = useState(false)
  const [filters, setFilters] = useState<DashboardFilters>(props.currentFilters)
  const [error, setError] = useState('')

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      const range = resolveDashboardFiltersRange(props.currentFilters)
      setFilters({
        ...props.currentFilters,
        start_timestamp: new Date(range.start_timestamp * 1000),
        end_timestamp: new Date(range.end_timestamp * 1000),
      })
      setError('')
    }
    setOpen(nextOpen)
  }

  const handleApply = () => {
    if (
      !filters.start_timestamp ||
      !filters.end_timestamp ||
      !Number.isFinite(filters.start_timestamp.getTime()) ||
      !Number.isFinite(filters.end_timestamp.getTime())
    ) {
      setError('Select a valid start and end time')
      return
    }
    try {
      getDashboardBuckets(
        resolveDashboardFiltersRange(filters),
        filters.time_granularity ?? 'hour'
      )
      props.onFilterChange({ ...filters, username: filters.username?.trim() })
      setOpen(false)
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : 'End time must be after start time'
      )
    }
  }

  const handleReset = () => {
    props.onReset()
    setOpen(false)
  }

  const handleChange = (
    field: keyof DashboardFilters,
    value: Date | string | undefined
  ) => {
    setError('')
    setFilters((prev) => {
      const next = { ...prev, [field]: value }
      if (field === 'start_timestamp' || field === 'end_timestamp') {
        next.range = undefined
        if (next.start_timestamp && next.end_timestamp) {
          next.range = {
            mode: 'custom',
            start: next.start_timestamp,
            end: next.end_timestamp,
          }
        }
      }
      return next
    })
  }

  const handleQuickRange = (
    preset: DashboardPreset,
    granularity: TimeGranularity
  ) => {
    const selection = { mode: 'preset', preset } as const
    const range = resolveDashboardRange(selection)
    setFilters((prev) => ({
      ...prev,
      range: selection,
      start_timestamp: new Date(range.start_timestamp * 1000),
      end_timestamp: new Date(range.end_timestamp * 1000),
      time_granularity: granularity,
    }))
    setError('')
  }

  return (
    <Dialog
      open={open}
      onOpenChange={handleOpenChange}
      trigger={
        <Button variant='outline' size='sm'>
          <Filter className='mr-2 h-4 w-4' />
          {t('Filter')}
        </Button>
      }
      title={t(props.titleKey ?? 'Model Analytics Filters')}
      description={t(
        props.descriptionKey ??
          'Filter the model analytics view by time range and user.'
      )}
      contentClassName='max-sm:h-dvh max-sm:w-screen max-sm:max-w-none max-sm:rounded-none max-sm:p-4 sm:max-w-lg'
      contentHeight='min(48vh, 460px)'
      footerClassName='grid grid-cols-2 gap-2 sm:flex'
      footer={
        <>
          <Button onClick={handleReset} variant='outline' type='button'>
            <RotateCcw className='mr-2 h-4 w-4' />
            {t('Reset')}
          </Button>
          <Button onClick={handleApply} type='submit'>
            <Search className='mr-2 h-4 w-4' />
            {t('Apply Filters')}
          </Button>
        </>
      }
    >
      <ScrollArea className='h-full pr-3 sm:pr-4'>
        <div className='grid gap-2.5 py-2'>
          {/* Quick time range selection */}
          <div className='grid gap-2'>
            <Label className='flex items-center gap-2'>
              <Calendar className='h-4 w-4' />
              {t('Quick Range')}
            </Label>
            <div className='grid grid-cols-2 gap-2 sm:grid-cols-3'>
              {TIME_RANGE_PRESETS.map((range) => (
                <Button
                  key={range.value}
                  type='button'
                  size='sm'
                  variant={
                    filters.range?.mode === 'preset' &&
                    filters.range.preset === range.value
                      ? 'default'
                      : 'outline'
                  }
                  aria-pressed={
                    filters.range?.mode === 'preset' &&
                    filters.range.preset === range.value
                  }
                  onClick={() =>
                    handleQuickRange(range.value, range.granularity)
                  }
                  className={cn(
                    'flex-1',
                    filters.range?.mode === 'preset' &&
                      filters.range.preset === range.value &&
                      'ring-ring ring-2 ring-offset-2'
                  )}
                >
                  {t(range.label)}
                </Button>
              ))}
            </div>
          </div>

          <p className='text-muted-foreground text-xs'>
            {t('Last N days includes today. All times are Beijing time.')}
          </p>
          <SectionDivider label={t('Custom Time Range')} />

          {/* Custom time range */}
          <div className='grid gap-2.5'>
            <div
              role='group'
              aria-label={t('Start Time')}
              className='grid gap-2'
            >
              <Label htmlFor='start_timestamp'>{t('Start Time')}</Label>
              <DateTimePicker
                id='start_timestamp'
                timeZone='Asia/Shanghai'
                value={filters.start_timestamp}
                onChange={(date) =>
                  handleChange('start_timestamp', date || undefined)
                }
                placeholder={t('Select start time')}
              />
            </div>

            <div role='group' aria-label={t('End Time')} className='grid gap-2'>
              <Label htmlFor='end_timestamp'>{t('End Time')}</Label>
              <DateTimePicker
                id='end_timestamp'
                timeZone='Asia/Shanghai'
                value={filters.end_timestamp}
                onChange={(date) =>
                  handleChange('end_timestamp', date || undefined)
                }
                placeholder={t('Select end time')}
              />
            </div>
          </div>

          {error && (
            <p role='alert' className='text-destructive text-xs'>
              {t(error)}
            </p>
          )}
          <SectionDivider label={t('Chart Settings')} />

          <div className='grid gap-2'>
            <Label htmlFor='time_granularity'>{t('Time Granularity')}</Label>
            <Select
              items={TIME_GRANULARITY_OPTIONS.map((option) => ({
                value: option.value,
                label: t(option.label),
              }))}
              value={filters.time_granularity}
              onValueChange={(value) =>
                handleChange('time_granularity', value as TimeGranularity)
              }
            >
              <SelectTrigger id='time_granularity'>
                <SelectValue placeholder={t('Select time granularity')} />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectGroup>
                  {TIME_GRANULARITY_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {t(option.label)}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>

          {/* Admin-only fields */}
          {isAdmin && props.showUsername !== false && (
            <>
              <SectionDivider label={t('Admin Only')} />

              <div className='grid gap-2'>
                <Label htmlFor='username'>{t('Username')}</Label>
                <Input
                  id='username'
                  placeholder={t('Filter by username')}
                  value={filters.username}
                  onChange={(e) => handleChange('username', e.target.value)}
                />
              </div>
            </>
          )}
        </div>
      </ScrollArea>
    </Dialog>
  )
}
