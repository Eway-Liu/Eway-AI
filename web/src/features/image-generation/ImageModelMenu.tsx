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
import { useId } from 'react'
import { useTranslation } from 'react-i18next'

import { FieldLabel } from '@/components/ui/field'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'

import type { ImageParameters } from './api'

export function ImageModelMenu(props: {
  models: string[]
  parameters: Record<string, ImageParameters>
  model: string
  onModelChange: (model: string) => void
  disabled: boolean
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const titleId = useId()

  return (
    <section className='min-w-0 space-y-2.5'>
      <h2
        id={titleId}
        className='flex items-center gap-2 text-sm font-semibold'
      >
        {t('Supported models')}{' '}
        <span className='bg-muted text-muted-foreground rounded-md px-1.5 text-xs tabular-nums'>
          {formatNumber(props.models.length, locale)}
        </span>
      </h2>
      <RadioGroup
        aria-labelledby={titleId}
        value={props.model}
        onValueChange={props.onModelChange}
        disabled={props.disabled}
        className='max-h-80 grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] overflow-y-auto p-px @xl/content:grid-cols-[repeat(auto-fit,minmax(max(23%,13.5rem),1fr))]'
      >
        {props.models.map((name, index) => {
          const options = props.parameters[name]
          const sizes = options?.sizes?.filter((size) => size !== 'auto').length
          const qualities = options?.qualities?.filter(
            (quality) => quality !== 'auto'
          ).length
          const summary = []
          if (sizes) {
            summary.push(
              t('Size presets ({{total}})', {
                total: formatNumber(sizes, locale),
              })
            )
          }
          if (qualities) {
            summary.push(
              t('Quality levels ({{total}})', {
                total: formatNumber(qualities, locale),
              })
            )
          }
          const features = []
          if (options?.complexities?.length) features.push(t('Complexity'))
          if (options?.max_references) features.push(t('Image-to-image'))
          const id = `${titleId}-${index}`
          return (
            <FieldLabel
              key={name}
              htmlFor={id}
              className='bg-card hover:border-primary/50 has-data-checked:border-primary dark:has-data-checked:border-primary relative w-full min-w-0 cursor-pointer justify-between gap-1.5 rounded-xl border p-2 text-xs transition-colors has-data-disabled:cursor-default has-data-disabled:opacity-60 @xl/content:gap-3 @xl/content:px-3.5 @xl/content:py-2.5 @xl/content:text-sm'
            >
              <span className='grid min-w-0 gap-1'>
                <span
                  id={`${id}-name`}
                  className='font-semibold [overflow-wrap:anywhere]'
                >
                  {name}
                </span>
                <span
                  id={`${id}-summary`}
                  className='text-muted-foreground pe-5 text-xs font-normal @xl/content:pe-0'
                >
                  {summary.join(' · ') || t('Prompt only')}
                  {features.length > 0 && (
                    <span className='block @5xl/content:inline'>
                      <span className='hidden @5xl/content:inline'> · </span>
                      {features.join(' · ')}
                    </span>
                  )}
                </span>
              </span>
              <RadioGroupItem
                id={id}
                aria-labelledby={`${id}-name`}
                aria-describedby={`${id}-summary`}
                value={name}
                className='absolute end-2 bottom-2 after:inset-0 @xl/content:relative @xl/content:end-auto @xl/content:bottom-auto'
              />
            </FieldLabel>
          )
        })}
      </RadioGroup>
    </section>
  )
}
