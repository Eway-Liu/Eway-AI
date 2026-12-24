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
import { ChevronRight, Megaphone } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { useAnnouncements } from '@/features/dashboard/hooks/use-status-data'
import { getPreviewLines } from '@/features/dashboard/lib'
import type { AnnouncementItem } from '@/features/dashboard/types'
import { getAnnouncementColorClass } from '@/lib/colors'
import { formatDateTimeObject } from '@/lib/time'
import { cn } from '@/lib/utils'

import { AnnouncementDetailModal } from './announcement-detail-dialog'

const COLLAPSED_OLDER_COUNT = 2

export function AnnouncementsPanel() {
  const { t } = useTranslation()
  const { items } = useAnnouncements()
  const [selected, setSelected] = useState<AnnouncementItem | null>(null)
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [expanded, setExpanded] = useState(false)

  if (items.length === 0) return null

  const latest = items[0]
  const [headline, ...body] = getPreviewLines(latest.content)
  const older = items.slice(1)
  const visibleOlder = expanded ? older : older.slice(0, COLLAPSED_OLDER_COUNT)

  const openDetails = (item: AnnouncementItem) => {
    setSelected(item)
    setIsDialogOpen(true)
  }

  return (
    <section
      className='border-primary/40 bg-primary/10 overflow-hidden rounded-2xl border'
      aria-labelledby='announcements-title'
    >
      <button
        type='button'
        onClick={() => openDetails(latest)}
        className='hover:bg-primary/5 focus-visible:ring-ring flex w-full items-start gap-4 px-4 py-4 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset sm:px-6 sm:py-5'
      >
        <span className='bg-primary text-primary-foreground flex size-10 shrink-0 items-center justify-center rounded-xl'>
          <Megaphone className='size-5' aria-hidden='true' />
        </span>
        <span className='flex min-w-0 flex-1 flex-col gap-1.5'>
          <span className='text-muted-foreground flex flex-wrap items-center gap-x-3 text-xs'>
            <span
              id='announcements-title'
              className='text-foreground text-sm font-semibold'
            >
              {t('Announcements')}
            </span>
            <span
              className={cn(
                'size-2 rounded-full',
                getAnnouncementColorClass(latest.type)
              )}
            />
            {latest.publishDate && (
              <time>{formatDateTimeObject(new Date(latest.publishDate))}</time>
            )}
            <span className='ml-auto flex items-center gap-0.5'>
              <span className='max-sm:sr-only'>{t('View details')}</span>
              <ChevronRight className='size-3.5' aria-hidden='true' />
            </span>
          </span>
          <span className='line-clamp-3 text-base font-semibold wrap-anywhere'>
            {headline}
          </span>
          {body.length > 0 && (
            <span className='text-foreground/80 line-clamp-5 text-sm leading-relaxed wrap-anywhere whitespace-pre-line'>
              {body.join('\n')}
            </span>
          )}
        </span>
      </button>

      {older.length > 0 && (
        <ul className='border-primary/20 border-t'>
          {visibleOlder.map((item, index) => (
            <li key={item.id ?? `announcement-${index}`}>
              <button
                type='button'
                onClick={() => openDetails(item)}
                className='hover:bg-primary/5 focus-visible:ring-ring flex w-full items-center gap-3 px-4 py-2 text-left text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset sm:px-6'
              >
                <span
                  className={cn(
                    'size-2 shrink-0 rounded-full',
                    getAnnouncementColorClass(item.type)
                  )}
                />
                <span className='min-w-0 flex-1 truncate'>
                  {getPreviewLines(item.content).join(' ')}
                </span>
                {item.publishDate && (
                  <time className='text-muted-foreground hidden shrink-0 text-xs sm:block'>
                    {formatDateTimeObject(new Date(item.publishDate))}
                  </time>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
      {older.length > COLLAPSED_OLDER_COUNT && (
        <div className='px-2 pb-2 sm:px-4'>
          <Button
            variant='ghost'
            size='sm'
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? t('Show less') : t('View all')}
          </Button>
        </div>
      )}

      <AnnouncementDetailModal
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        announcement={selected}
      />
    </section>
  )
}
