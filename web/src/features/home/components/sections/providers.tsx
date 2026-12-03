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
import { useTranslation } from 'react-i18next'

import { getLobeIcon } from '@/lib/lobe-icon'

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

export function Providers() {
  const { t } = useTranslation()

  return (
    <section className='border-border/60 relative z-10 border-y px-6 py-10'>
      <div className='mx-auto flex max-w-6xl flex-col gap-6 md:flex-row md:items-center md:gap-12'>
        <p className='text-muted-foreground shrink-0 text-sm md:max-w-[12rem]'>
          {t('Models from these providers and more')}
        </p>
        <ul className='grid flex-1 grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4 lg:grid-cols-8'>
          {PROVIDERS.map((provider) => (
            <li
              key={provider.name}
              className='text-foreground/80 flex items-center gap-2 text-sm font-medium'
            >
              <span aria-hidden='true' className='flex size-5 items-center'>
                {getLobeIcon(provider.icon, 20)}
              </span>
              {provider.name}
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
