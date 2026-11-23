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
import { Download, ExternalLink, ImageIcon, Loader2 } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { EmptyState } from '@/components/empty-state'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

type ImageStatus = { src: string; dimensions: string | null }

export function ImagePreview(props: { src: string | null; pending: boolean }) {
  const { t } = useTranslation()
  const titleId = useId()
  const [imageStatus, setImageStatus] = useState<ImageStatus | null>(null)
  const [downloading, setDownloading] = useState(false)
  const src = props.src
  const remote = src != null && !src.startsWith('data:')
  const status = imageStatus?.src === src ? imageStatus : null
  const imageError = status?.dimensions === null

  async function downloadImage() {
    if (!src || downloading) return
    setDownloading(true)
    try {
      const response = await fetch(src, {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      })
      if (!response.ok) throw new Error()
      const blob = await response.blob()
      const format = /^image\/(png|jpeg|webp|gif)$/.exec(blob.type)?.[1]
      if (!format) throw new Error()
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `generated-image.${format}`
      anchor.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch {
      toast.error(t('Could not download the image'), {
        action: remote
          ? {
              label: t('Open image'),
              onClick: () => window.open(src, '_blank', 'noopener,noreferrer'),
            }
          : undefined,
      })
    } finally {
      setDownloading(false)
    }
  }

  return (
    <section
      aria-labelledby={titleId}
      className='bg-card min-w-0 rounded-2xl border p-2.5 sm:p-3'
    >
      <header className='flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-2 pb-2.5 sm:px-2.5'>
        <div className='flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1'>
          <ImageIcon
            className='text-muted-foreground size-4'
            aria-hidden='true'
          />
          <h2 id={titleId} className='text-sm font-semibold'>
            {t('Image preview')}
          </h2>
          {status?.dimensions && !props.pending && (
            <span className='text-muted-foreground text-xs tabular-nums'>
              {status.dimensions}
            </span>
          )}
        </div>
        {src && !props.pending && (
          <div className='flex flex-wrap items-center gap-1.5'>
            {remote && (
              <Button
                variant='ghost'
                aria-label={t('Open image')}
                title={t('Open image')}
                render={<a href={src} target='_blank' rel='noreferrer' />}
              >
                <ExternalLink aria-hidden='true' />
                <span className='hidden sm:inline'>{t('Open image')}</span>
              </Button>
            )}
            <Button
              variant='outline'
              onClick={() => void downloadImage()}
              disabled={downloading}
            >
              <Download aria-hidden='true' />
              {t('Download')}
            </Button>
          </div>
        )}
      </header>

      <div
        className='bg-muted/50 relative flex min-h-64 min-w-0 items-center justify-center overflow-hidden rounded-xl border bg-[radial-gradient(var(--border)_1px,transparent_1px)] bg-size-[18px_18px] p-3 sm:p-5 @3xl/content:min-h-[32rem]'
        aria-busy={props.pending}
      >
        {src && !imageError && (
          <img
            src={src}
            alt={t('Generated image')}
            className={cn(
              'block h-auto max-h-[min(67svh,46rem)] max-w-full rounded-lg object-contain',
              props.pending && 'opacity-30'
            )}
            onLoad={(event) => {
              const { naturalWidth, naturalHeight } = event.currentTarget
              setImageStatus({
                src,
                dimensions: `${naturalWidth} × ${naturalHeight}`,
              })
            }}
            onError={() => setImageStatus({ src, dimensions: null })}
            referrerPolicy='no-referrer'
          />
        )}
        {!props.pending && (!src || imageError) && (
          <EmptyState
            className='[&_[data-slot=empty-icon]]:bg-card min-h-0 [&_[data-slot=empty-icon]]:size-12 [&_[data-slot=empty-icon]]:rounded-xl [&_[data-slot=empty-icon]]:border [&_[data-slot=empty-icon]_svg]:size-5'
            icon={ImageIcon}
            title={
              imageError
                ? t('Could not preview the image')
                : t('Your image will appear here')
            }
          />
        )}
        {props.pending && (
          <div className='absolute inset-0 flex items-center justify-center'>
            <div className='bg-card/95 flex items-center gap-2.5 rounded-full border px-4 py-2.5 text-sm font-medium shadow-sm'>
              <Loader2
                className='text-primary size-4 motion-safe:animate-spin'
                aria-hidden='true'
              />
              {t('Generating...')}
            </div>
          </div>
        )}
      </div>
      <span className='sr-only' role='status'>
        {props.pending ? t('Generating...') : ''}
      </span>
    </section>
  )
}
