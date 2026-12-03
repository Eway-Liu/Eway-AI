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
import { CherryStudio } from '@lobehub/icons'
import { Code } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { useSystemConfig } from '@/hooks/use-system-config'
import { getLobeIcon } from '@/lib/lobe-icon'

interface GatewayDiagramProps {
  baseUrl: string
}

const PROVIDERS = [
  { name: 'OpenAI', icon: 'OpenAI' },
  { name: 'Claude', icon: 'Claude.Color' },
  { name: 'Gemini', icon: 'Gemini.Color' },
  { name: 'DeepSeek', icon: 'DeepSeek.Color' },
  { name: 'Qwen', icon: 'Qwen.Color' },
  { name: 'Doubao', icon: 'Doubao.Color' },
  { name: 'Kimi', icon: 'Kimi' },
  { name: 'Grok', icon: 'Grok' },
] as const

const APP_CHIP_CLASSES =
  'border-border bg-background text-foreground/85 inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-medium'

/**
 * Shows how requests travel: client apps -> this gateway -> upstream providers.
 */
export function GatewayDiagram(props: GatewayDiagramProps) {
  const { t } = useTranslation()
  const { systemName, logo } = useSystemConfig()

  return (
    <figure className='border-border bg-card w-full max-w-[32rem] rounded-2xl border p-6 shadow-sm sm:p-8'>
      <figcaption className='text-muted-foreground text-xs'>
        {t('Your apps')}
      </figcaption>
      <ul className='mt-3 flex flex-wrap gap-2'>
        <li>
          <a
            href='https://cherry-ai.com'
            target='_blank'
            rel='noopener noreferrer'
            className={`${APP_CHIP_CLASSES} hover:border-primary/50 focus-visible:ring-ring outline-none focus-visible:ring-2`}
          >
            <CherryStudio.Color size={16} aria-hidden='true' />
            Cherry Studio
          </a>
        </li>
        <li>
          <a
            href='https://ccswitch.io'
            target='_blank'
            rel='noopener noreferrer'
            className={`${APP_CHIP_CLASSES} hover:border-primary/50 focus-visible:ring-ring outline-none focus-visible:ring-2`}
          >
            <img
              src='https://ccswitch.io/favicon.png'
              alt=''
              aria-hidden='true'
              className='size-4 rounded object-contain'
            />
            CC Switch
          </a>
        </li>
        <li className={APP_CHIP_CLASSES}>
          <Code className='text-muted-foreground size-4' aria-hidden='true' />
          SDK
        </li>
        <li className={`${APP_CHIP_CLASSES} text-muted-foreground`}>
          {t('More Apps')}
        </li>
      </ul>

      <div aria-hidden='true' className='bg-primary/40 mx-auto h-8 w-0.5' />

      <div className='bg-primary text-primary-foreground flex items-center gap-3 rounded-xl px-4 py-3.5'>
        <img
          src={logo}
          alt=''
          aria-hidden='true'
          className='size-9 shrink-0 rounded-lg bg-white/90 object-contain p-1'
        />
        <div className='min-w-0'>
          <p className='truncate text-base font-semibold'>{systemName}</p>
          <p className='text-primary-foreground/75 truncate font-mono text-xs'>
            {props.baseUrl}
          </p>
        </div>
      </div>

      <div aria-hidden='true' className='bg-primary/40 mx-auto h-8 w-0.5' />

      <div className='bg-muted/60 rounded-xl px-4 pt-3 pb-4'>
        <p className='text-muted-foreground text-xs'>{t('Upstream')}</p>
        <ul className='mt-3 grid grid-cols-4 gap-x-2 gap-y-4'>
          {PROVIDERS.map((provider) => (
            <li
              key={provider.name}
              className='text-foreground/80 flex flex-col items-center gap-1.5 text-xs'
            >
              <span
                aria-hidden='true'
                className='flex size-6 items-center justify-center'
              >
                {getLobeIcon(provider.icon, 22)}
              </span>
              {provider.name}
            </li>
          ))}
        </ul>
      </div>
    </figure>
  )
}
