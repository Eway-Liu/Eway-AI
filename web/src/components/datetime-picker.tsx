import timezone from 'dayjs/plugin/timezone'
import utc from 'dayjs/plugin/utc'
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
import { ChevronDownIcon } from 'lucide-react'
import * as React from 'react'
import { enUS, fr, ja, ru, vi, zhCN, zhTW } from 'react-day-picker/locale'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { Input } from '@/components/ui/input'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import dayjs from '@/lib/dayjs'
import { cn } from '@/lib/utils'

dayjs.extend(utc)
dayjs.extend(timezone)

const calendarLocales = {
  en: enUS,
  zhCN,
  zhTW,
  fr,
  ru,
  ja,
  vi,
} as const

interface DateTimePickerProps {
  id?: string
  timeZone?: string
  value?: Date
  onChange?: (date: Date | undefined) => void
  placeholder?: string
  className?: string
}

export function DateTimePicker({
  id,
  timeZone,
  value,
  onChange,
  placeholder,
  className,
}: DateTimePickerProps) {
  const { t, i18n } = useTranslation()
  const placeholderText = placeholder ?? t('Select date')
  const calendarLocale =
    calendarLocales[i18n.language as keyof typeof calendarLocales] ?? enUS
  const currentYear = new Date().getFullYear()
  const [open, setOpen] = React.useState(false)
  const [date, setDate] = React.useState<Date | undefined>(value)
  const zonedValue = date && timeZone ? dayjs(date).tz(timeZone) : dayjs(date)
  const calendarValue =
    date && timeZone
      ? new Date(zonedValue.year(), zonedValue.month(), zonedValue.date())
      : date
  const [month, setMonth] = React.useState<Date | undefined>(calendarValue)
  const [time, setTime] = React.useState<string>('00:00:00')

  React.useEffect(() => {
    setDate(value)
    const calendarDate =
      value && timeZone ? dayjs(value).tz(timeZone) : undefined
    setMonth(
      calendarDate
        ? new Date(
            calendarDate.year(),
            calendarDate.month(),
            calendarDate.date()
          )
        : value
    )
    if (value) {
      setTime(
        (timeZone ? dayjs(value).tz(timeZone) : dayjs(value)).format('HH:mm:ss')
      )
    }
  }, [value, timeZone])

  const handleDateSelect = (selectedDate: Date | undefined) => {
    if (selectedDate) {
      const [hours, minutes, seconds = 0] = time.split(':').map(Number)
      let newDate = new Date(selectedDate)
      if (timeZone) {
        newDate = dayjs
          .tz(`${dayjs(selectedDate).format('YYYY-MM-DD')} ${time}`, timeZone)
          .toDate()
      } else {
        newDate.setHours(hours, minutes, seconds, 0)
      }
      setDate(newDate)
      setMonth(selectedDate)
      onChange?.(newDate)
      setOpen(false)
    } else {
      setDate(undefined)
      setMonth(undefined)
      onChange?.(undefined)
    }
  }

  const handleTimeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newTime = e.target.value
    // The browser reports an emptied or half-cleared field as ''. Keep the
    // current time: the field shows it again and no invalid date goes out.
    if (!newTime) return
    setTime(newTime)

    if (date) {
      // A browser may omit :00 seconds from the value.
      const [hours, minutes, seconds = 0] = newTime.split(':').map(Number)
      let newDate = new Date(date)
      if (timeZone) {
        newDate = dayjs
          .tz(
            `${dayjs(date).tz(timeZone).format('YYYY-MM-DD')} ${newTime}`,
            timeZone
          )
          .toDate()
      } else {
        newDate.setHours(hours, minutes, seconds, 0)
      }
      setDate(newDate)
      onChange?.(newDate)
    }
  }

  const handleClear = () => {
    setDate(undefined)
    setMonth(undefined)
    setTime('00:00:00')
    onChange?.(undefined)
  }

  return (
    <div className={cn('flex gap-2', className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button
              id={id}
              variant='outline'
              className={cn(
                'flex-1 justify-between font-normal',
                !date && 'text-muted-foreground'
              )}
            />
          }
        >
          {date
            ? (timeZone ? dayjs(date).tz(timeZone) : dayjs(date)).format(
                'YYYY-MM-DD'
              )
            : placeholderText}
          <ChevronDownIcon className='h-4 w-4 opacity-50' />
        </PopoverTrigger>
        <PopoverContent className='w-auto overflow-hidden p-0' align='start'>
          <Calendar
            mode='single'
            selected={calendarValue}
            month={month}
            onMonthChange={setMonth}
            captionLayout='dropdown'
            onSelect={handleDateSelect}
            locale={calendarLocale}
            startMonth={new Date(currentYear - 100, 0)}
            endMonth={new Date(currentYear + 100, 11)}
          />
        </PopoverContent>
      </Popover>
      <Input
        type='time'
        step={1}
        value={time}
        aria-label={t('Time')}
        onChange={handleTimeChange}
        className='w-32 appearance-none [&::-webkit-calendar-picker-indicator]:hidden [&::-webkit-calendar-picker-indicator]:appearance-none'
        disabled={!date}
      />
      {date && (
        <Button
          type='button'
          variant='outline'
          size='icon'
          onClick={handleClear}
          className='shrink-0'
          aria-label='Clear'
        >
          <span aria-hidden='true'>✕</span>
        </Button>
      )}
    </div>
  )
}
