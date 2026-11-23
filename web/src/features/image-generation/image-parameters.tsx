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
import {
  Frame,
  RectangleHorizontal,
  RectangleVertical,
  Square,
  type LucideIcon,
} from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'

import { Label } from '@/components/ui/label'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'

import type { ImageParameters } from './api'

export function ImageParameterFields(props: {
  options: ImageParameters
  size: string
  quality: string
  onSizeChange: (size: string) => void
  onQualityChange: (quality: string) => void
  disabled: boolean
}) {
  const { t } = useTranslation()
  const sizeId = useId()
  const qualityId = useId()
  const sizePresets: Record<string, { icon: LucideIcon; label: string }> = {
    auto: { icon: Frame, label: t('Auto') },
    '1024x1024': { icon: Square, label: t('Square') },
    '1536x1024': { icon: RectangleHorizontal, label: t('Landscape') },
    '1024x1536': { icon: RectangleVertical, label: t('Portrait') },
  }
  const qualityLabels: Record<string, string> = {
    auto: t('Auto'),
    low: t('Low'),
    medium: t('Medium'),
    high: t('High'),
    xhigh: t('Very high'),
    max: t('Maximum'),
  }

  return (
    <div className='space-y-4'>
      <div className='space-y-2'>
        <p id={sizeId} className='text-sm font-medium'>
          {t('Image size')}
        </p>
        <ToggleGroup
          aria-labelledby={sizeId}
          value={[props.size]}
          onValueChange={(values) => {
            if (values[0]) props.onSizeChange(values[0])
          }}
          disabled={props.disabled}
          spacing={1}
          variant='outline'
          className='grid w-full grid-cols-2 gap-1.5 min-[360px]:grid-cols-4'
        >
          {props.options.sizes.map((size) => {
            const dimensions = size.replace('x', '×')
            const preset = sizePresets[size]
            const Icon = preset?.icon ?? Frame
            return (
              <ToggleGroupItem
                key={size}
                type='button'
                value={size}
                title={size === 'auto' ? preset?.label : dimensions}
                className='text-muted-foreground aria-pressed:border-primary/40 aria-pressed:bg-primary/10 aria-pressed:text-foreground hover:border-primary/30 h-18 min-w-0 flex-col gap-0.5 rounded-lg px-1'
              >
                <Icon className='mb-0.5 size-4' aria-hidden='true' />
                <span className='max-w-full truncate text-xs'>
                  {preset?.label ?? dimensions}
                </span>
                {preset && size !== 'auto' && (
                  <span className='text-[0.625rem] font-normal tabular-nums'>
                    {dimensions}
                  </span>
                )}
              </ToggleGroupItem>
            )
          })}
        </ToggleGroup>
      </div>
      <div className='min-w-0 space-y-2'>
        <Label htmlFor={qualityId}>{t('Image quality')}</Label>
        <NativeSelect
          id={qualityId}
          className='w-full [&_select]:h-10'
          value={props.quality}
          disabled={props.disabled}
          onChange={(event) => props.onQualityChange(event.target.value)}
        >
          {props.options.qualities.map((quality) => (
            <NativeSelectOption key={quality} value={quality}>
              {qualityLabels[quality] ?? quality}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
    </div>
  )
}
