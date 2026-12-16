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

import {
  Field,
  FieldTitle,
  FieldLabel,
  FieldDescription,
} from '@/components/ui/field'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { cn } from '@/lib/utils'

import type { ImageParameters, ImageSettings } from './api'
import { getImageQualityLabels } from './image-quality'

export function ImageParameterFields(props: {
  options: ImageParameters
  settings: ImageSettings
  onChange: (settings: ImageSettings) => void
  disabled: boolean
}) {
  const { t } = useTranslation()
  const sizeId = useId()
  const backgroundId = useId()
  const formatId = useId()
  const backgroundLabels: Record<string, string> = {
    auto: t('Auto'),
    opaque: t('Opaque'),
    transparent: t('Transparent'),
  }
  const sizePresets: Record<string, { icon: LucideIcon; label: string }> = {
    auto: { icon: Frame, label: t('Auto') },
    '1024x1024': { icon: Square, label: t('Square') },
    '1536x1024': { icon: RectangleHorizontal, label: t('Landscape') },
    '1024x1536': { icon: RectangleVertical, label: t('Portrait') },
  }

  return (
    <>
      {!!props.options.sizes?.length && (
        <Field>
          <FieldTitle id={sizeId}>{t('Image size')}</FieldTitle>
          <ToggleGroup
            aria-labelledby={sizeId}
            value={[props.settings.size ?? 'auto']}
            onValueChange={(values) => {
              if (values[0]) {
                props.onChange({ ...props.settings, size: values[0] })
              }
            }}
            disabled={props.disabled}
            spacing={1}
            variant='outline'
            className='grid w-full grid-cols-2 gap-1.5 @[19rem]/field-group:grid-cols-4'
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
                  className='text-muted-foreground aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-foreground hover:border-primary/30 h-16 min-w-0 flex-col gap-0.5 rounded-lg px-1'
                >
                  <Icon className='mb-0.5 size-4' aria-hidden='true' />
                  <span className='max-w-full truncate text-xs'>
                    {preset?.label ?? dimensions}
                  </span>
                  {preset && size !== 'auto' && (
                    <span className='text-[0.6875rem] font-normal tabular-nums'>
                      {dimensions}
                    </span>
                  )}
                </ToggleGroupItem>
              )
            })}
          </ToggleGroup>
        </Field>
      )}
      {!!props.options.qualities?.length && (
        <LevelSelector
          label={t('Image quality')}
          values={props.options.qualities}
          value={props.settings.quality ?? 'auto'}
          disabled={props.disabled}
          onChange={(quality) => props.onChange({ ...props.settings, quality })}
        />
      )}
      {!!props.options.complexities?.length && (
        <LevelSelector
          label={t('Planning complexity')}
          values={['default', ...props.options.complexities]}
          value={props.settings.complexity ?? 'default'}
          disabled={props.disabled}
          onChange={(complexity) =>
            props.onChange({ ...props.settings, complexity })
          }
          description={t(
            'Higher complexity gives the model more time to plan the composition.'
          )}
        />
      )}
      {props.options.backgrounds?.length ||
      props.options.output_formats?.length ? (
        <div className='grid gap-3 @[16rem]/field-group:grid-cols-2'>
          {!!props.options.backgrounds?.length && (
            <Field>
              <FieldLabel htmlFor={backgroundId}>
                {t('Image background')}
              </FieldLabel>
              <NativeSelect
                id={backgroundId}
                className='w-full [&_select]:h-9'
                disabled={props.disabled}
                value={props.settings.background ?? 'auto'}
                onChange={(event) =>
                  props.onChange({
                    ...props.settings,
                    background: event.target.value,
                  })
                }
              >
                {props.options.backgrounds.map((background) => (
                  <NativeSelectOption key={background} value={background}>
                    {backgroundLabels[background] ?? background}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
          )}
          {!!props.options.output_formats?.length && (
            <Field>
              <FieldLabel htmlFor={formatId}>{t('Output format')}</FieldLabel>
              <NativeSelect
                id={formatId}
                className='w-full [&_select]:h-9'
                disabled={props.disabled}
                value={props.settings.output_format ?? ''}
                onChange={(event) =>
                  props.onChange({
                    ...props.settings,
                    output_format: event.target.value,
                  })
                }
              >
                <NativeSelectOption value=''>{t('Default')}</NativeSelectOption>
                {props.options.output_formats.map((format) => (
                  <NativeSelectOption
                    key={format}
                    value={format}
                    disabled={
                      format === 'jpeg' &&
                      props.settings.background === 'transparent'
                    }
                  >
                    {format.toUpperCase()}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
          )}
        </div>
      ) : null}
    </>
  )
}

function LevelSelector(props: {
  label: string
  description?: string
  values: string[]
  value: string
  disabled: boolean
  onChange: (value: string) => void
}) {
  const { t } = useTranslation()
  const id = useId()
  const labels: Record<string, string> = {
    ...getImageQualityLabels(t),
    default: t('Default'),
  }
  return (
    <Field>
      <FieldTitle id={id}>{props.label}</FieldTitle>
      <ToggleGroup
        aria-labelledby={id}
        value={[props.value]}
        disabled={props.disabled}
        spacing={1}
        variant='outline'
        onValueChange={(values) => {
          if (values[0]) props.onChange(values[0])
        }}
        className={cn(
          'grid w-full grid-cols-2 gap-1.5',
          props.values.length > 4
            ? '@[16rem]/field-group:grid-cols-3 @[23rem]/field-group:grid-cols-6'
            : '@[19rem]/field-group:grid-cols-4'
        )}
      >
        {props.values.map((level) => (
          <ToggleGroupItem
            key={level}
            type='button'
            value={level}
            className='text-muted-foreground aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-foreground hover:border-primary/30 h-auto min-h-9 min-w-0 px-1 py-1 text-xs [overflow-wrap:anywhere] whitespace-normal'
          >
            {labels[level] ?? level}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {props.description && (
        <FieldDescription className='text-xs'>
          {props.description}
        </FieldDescription>
      )}
    </Field>
  )
}
