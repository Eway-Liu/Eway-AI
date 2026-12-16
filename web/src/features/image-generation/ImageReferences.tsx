import { ImagePlus, X } from 'lucide-react'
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
import { nanoid } from 'nanoid'
import { useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldError } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'

import { useImageUrl } from './use-image-url'

const formats = ['image/png', 'image/jpeg', 'image/webp']

export type ImageReference = { id: string; file: File }

export function ImageReferences(props: {
  files: ImageReference[]
  onChange: (files: ImageReference[]) => void
  maxFiles: number
  maxBytes: number
  disabled: boolean
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const input = useRef<HTMLInputElement>(null)
  const [invalid, setInvalid] = useState(false)
  const hintId = useId()
  const hint = t(
    'PNG, JPEG or WebP · Up to {{limit}} images, {{size}} MB total',
    {
      limit: formatNumber(props.maxFiles, locale),
      size: formatNumber(props.maxBytes / 1024 / 1024, locale),
    }
  )
  return (
    <Field>
      <Input
        type='file'
        className='hidden'
        ref={input}
        multiple
        accept={formats.join(',')}
        disabled={props.disabled}
        aria-label={t('Add reference images')}
        onChange={(event) => {
          const added = [...(event.currentTarget.files ?? [])]
          event.currentTarget.value = ''
          if (!added.length) return
          const files = [
            ...props.files,
            ...added.map((file) => ({ id: nanoid(), file })),
          ]
          if (
            files.some(
              ({ file }) => !formats.includes(file.type) || !file.size
            ) ||
            files.length > props.maxFiles ||
            files.reduce((sum, { file }) => sum + file.size, 0) > props.maxBytes
          ) {
            setInvalid(true)
            return
          }
          setInvalid(false)
          props.onChange(files)
        }}
      />
      <div className='flex flex-wrap gap-2'>
        {props.files.map(({ id, file }) => (
          <ReferenceThumbnail
            key={id}
            file={file}
            disabled={props.disabled}
            onRemove={() => {
              setInvalid(false)
              props.onChange(props.files.filter((item) => item.id !== id))
            }}
          />
        ))}
        <Button
          type='button'
          variant='outline'
          aria-describedby={hintId}
          aria-invalid={invalid}
          disabled={props.disabled || props.files.length >= props.maxFiles}
          onClick={() => input.current?.click()}
          className='h-auto min-h-10 flex-1 rounded-xl border-dashed text-sm whitespace-normal'
        >
          <ImagePlus aria-hidden='true' />
          {t('Add reference images')}
        </Button>
      </div>
      {invalid ? (
        <FieldError id={hintId}>
          {t('Could not add the selected images.')} {hint}
        </FieldError>
      ) : (
        <FieldDescription className='text-xs' id={hintId}>
          {hint}
        </FieldDescription>
      )}
    </Field>
  )
}

function ReferenceThumbnail(props: {
  file: File
  disabled: boolean
  onRemove: () => void
}) {
  const { t } = useTranslation()
  const url = useImageUrl(props.file)
  return (
    <div className='bg-muted relative size-16 rounded-lg border'>
      {url && (
        <img
          className='size-full rounded-lg object-cover'
          src={url}
          alt={props.file.name}
        />
      )}
      <Button
        size='icon-xs'
        type='button'
        variant='outline'
        className='absolute -end-1 -top-1 rounded-full'
        disabled={props.disabled}
        onClick={props.onRemove}
        aria-label={`${t('Remove')} ${props.file.name}`}
      >
        <X aria-hidden='true' />
      </Button>
    </div>
  )
}
