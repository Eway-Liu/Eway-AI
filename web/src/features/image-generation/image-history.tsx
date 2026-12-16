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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, History, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { formatTimestampToDate } from '@/lib/format'

import {
  deleteImageHistory,
  imageHistoryQueryKey,
  listImageHistory,
} from './history-store'
import { ImagePreview } from './image-preview'
import { getImageQualityLabels } from './image-quality'
import { useImageUrl } from './use-image-url'

export function ImageHistory(props: { userId: number }) {
  const { t } = useTranslation()

  return (
    <Sheet>
      <SheetTrigger render={<Button variant='outline' />}>
        <History aria-hidden='true' />
        {t('Image history')}
      </SheetTrigger>
      <SheetContent className='w-full gap-0 sm:max-w-lg'>
        <SheetHeader className='gap-1 border-b px-5 py-4 pe-12'>
          <SheetTitle>{t('Image history')}</SheetTitle>
          <SheetDescription>
            {t('Saved in this browser for your account.')}
          </SheetDescription>
        </SheetHeader>
        <ImageHistoryContent userId={props.userId} />
      </SheetContent>
    </Sheet>
  )
}

function ImageHistoryContent(props: { userId: number }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const backButton = useRef<HTMLButtonElement>(null)
  const historyList = useRef<HTMLUListElement>(null)
  const queryKey = imageHistoryQueryKey(props.userId)
  const history = useQuery({
    queryKey,
    queryFn: () => listImageHistory(props.userId),
    staleTime: 0,
    networkMode: 'always',
    retry: false,
    meta: { errorToast: false },
  })
  const remove = useMutation({
    mutationFn: (id: string) => deleteImageHistory(props.userId, id),
    networkMode: 'always',
    onSuccess: (_, id) => {
      queryClient.setQueryData<typeof history.data>(queryKey, (entries) =>
        entries?.filter((entry) => entry.id !== id)
      )
      setDeleteOpen(false)
      setSelectedId(null)
      void queryClient.invalidateQueries({ queryKey })
    },
    onError: () => toast.error(t('Could not delete the image from history')),
  })
  const selected = history.data?.find((entry) => entry.id === selectedId)
  const previewUrl = useImageUrl(selected?.image)
  const qualityLabels = getImageQualityLabels(t)

  useEffect(() => {
    if (selectedId) backButton.current?.focus()
    else if (
      historyList.current &&
      !historyList.current.contains(document.activeElement)
    ) {
      historyList.current.focus()
    }
  }, [selectedId])

  let content
  if (history.isPending) {
    content = <LoadingState />
  } else if (history.isError) {
    content = (
      <ErrorState
        title={t('Could not load image history')}
        onRetry={() => void history.refetch()}
      />
    )
  } else if (selected) {
    content = (
      <div className='space-y-4'>
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <Button
            ref={backButton}
            variant='ghost'
            onClick={() => setSelectedId(null)}
          >
            <ArrowLeft aria-hidden='true' />
            {t('Back')}
          </Button>
          <Button variant='outline' onClick={() => setDeleteOpen(true)}>
            <Trash2 aria-hidden='true' />
            {t('Delete')}
          </Button>
        </div>
        <ImagePreview src={previewUrl} pending={false} />
        <dl className='space-y-3 break-words'>
          <div>
            <dt className='font-medium'>{t('Prompt')}</dt>
            <dd className='text-muted-foreground whitespace-pre-wrap'>
              {selected.prompt}
            </dd>
          </div>
          <div className='grid grid-cols-2 gap-3'>
            <div>
              <dt className='font-medium'>{t('Model')}</dt>
              <dd className='text-muted-foreground'>{selected.model}</dd>
            </div>
            {selected.size && (
              <div>
                <dt className='font-medium'>{t('Image size')}</dt>
                <dd className='text-muted-foreground'>
                  {selected.size.replace('x', ' × ')}
                </dd>
              </div>
            )}
            {selected.quality && (
              <div>
                <dt className='font-medium'>{t('Image quality')}</dt>
                <dd className='text-muted-foreground'>
                  {qualityLabels[selected.quality] ?? selected.quality}
                </dd>
              </div>
            )}
            {selected.complexity && (
              <div>
                <dt className='font-medium'>{t('Planning complexity')}</dt>
                <dd className='text-muted-foreground'>
                  {qualityLabels[selected.complexity] ?? selected.complexity}
                </dd>
              </div>
            )}
            {selected.background && (
              <div>
                <dt className='font-medium'>{t('Image background')}</dt>
                <dd className='text-muted-foreground'>
                  {selected.background === 'transparent'
                    ? t('Transparent')
                    : t('Opaque')}
                </dd>
              </div>
            )}
            {selected.output_format && (
              <div>
                <dt className='font-medium'>{t('Output format')}</dt>
                <dd className='text-muted-foreground'>
                  {selected.output_format.toUpperCase()}
                </dd>
              </div>
            )}
          </div>
        </dl>
        <ConfirmDialog
          open={deleteOpen}
          onOpenChange={(open) => {
            if (!remove.isPending) setDeleteOpen(open)
          }}
          title={t('Delete saved image?')}
          desc={t(
            'This image and its prompt will be removed from this browser.'
          )}
          confirmText={remove.isPending ? t('Deleting...') : t('Delete')}
          destructive
          isLoading={remove.isPending}
          handleConfirm={() => remove.mutate(selected.id)}
        />
      </div>
    )
  } else if (history.data.length === 0) {
    content = <EmptyState icon={History} title={t('No saved images yet')} />
  } else {
    content = (
      <ul ref={historyList} tabIndex={-1} className='space-y-2'>
        {history.data.map((entry) => (
          <li key={entry.id}>
            <Button
              variant='outline'
              className='h-auto w-full justify-start gap-3 p-2 text-start whitespace-normal'
              onClick={() => setSelectedId(entry.id)}
            >
              <HistoryThumbnail image={entry.image} />
              <span className='min-w-0 space-y-1'>
                <span className='line-clamp-2 break-words'>{entry.prompt}</span>
                <span className='text-muted-foreground block truncate text-xs font-normal'>
                  {entry.model}
                </span>
                <time
                  className='text-muted-foreground block text-xs font-normal'
                  dateTime={new Date(entry.createdAt).toISOString()}
                >
                  {formatTimestampToDate(entry.createdAt, 'milliseconds')}
                </time>
              </span>
            </Button>
          </li>
        ))}
      </ul>
    )
  }
  return (
    <div className='min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5'>
      {content}
    </div>
  )
}

function HistoryThumbnail(props: { image: Blob }) {
  const src = useImageUrl(props.image)
  return (
    <span className='bg-muted block size-14 shrink-0 overflow-hidden rounded-md sm:size-16'>
      {src && (
        <img
          src={src}
          alt=''
          loading='lazy'
          className='size-full object-cover'
        />
      )}
    </span>
  )
}
