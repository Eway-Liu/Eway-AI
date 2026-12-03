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

export function HowItWorks() {
  const { t } = useTranslation()

  const steps = [
    {
      title: t('Configure'),
      desc: t(
        'Add your API keys, set up channels and configure access permissions'
      ),
    },
    {
      title: t('Connect'),
      desc: t(
        'Connect through OpenAI, Claude, Gemini, and other compatible API routes'
      ),
    },
    {
      title: t('Monitor'),
      desc: t('Track usage, costs and performance with real-time analytics'),
    },
  ]

  return (
    <section className='relative z-10 px-6 pb-24 md:pb-32'>
      <div className='mx-auto max-w-6xl'>
        <h2 className='text-3xl leading-tight font-bold tracking-tight md:text-5xl'>
          {t('Three steps to get started')}
        </h2>
        <ol className='mt-14 grid md:grid-cols-3'>
          {steps.map((step, index) => (
            <li
              key={step.title}
              className='border-border border-t py-8 md:border-t-0 md:border-l md:px-8 md:py-2 md:first:border-l-0 md:first:pl-0'
            >
              <span className='text-primary/30 text-7xl leading-none font-bold tracking-tighter tabular-nums'>
                {index + 1}
              </span>
              <h3 className='mt-6 text-xl font-semibold'>{step.title}</h3>
              <p className='text-muted-foreground mt-2 max-w-xs text-sm leading-relaxed'>
                {step.desc}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
