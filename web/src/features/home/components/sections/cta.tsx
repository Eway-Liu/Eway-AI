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
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'

interface CTAProps {
  className?: string
  isAuthenticated?: boolean
}

export function CTA(props: CTAProps) {
  const { t } = useTranslation()

  if (props.isAuthenticated) {
    return null
  }

  return (
    <section className='relative z-10 px-3 pb-6 sm:px-5'>
      <div className='home-ink relative mx-auto max-w-[88rem] overflow-hidden rounded-[2rem] px-6 py-20 text-center sm:px-10 md:py-28'>
        <div
          aria-hidden='true'
          className='pointer-events-none absolute -bottom-48 left-1/2 size-[40rem] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgb(224_185_140/0.18),transparent_65%)]'
        />
        <div className='relative mx-auto max-w-2xl'>
          <h2 className='text-3xl leading-tight font-bold tracking-tight text-balance md:text-5xl'>
            {t('Ready to simplify your AI integration?')}
          </h2>
          <p className='mt-5 text-base leading-relaxed text-[var(--ink-muted)]'>
            {t(
              'Deploy your own gateway and start routing requests through your configured upstream services.'
            )}
          </p>
          <div className='mt-9 flex flex-wrap justify-center gap-3'>
            <Button
              className='h-12 rounded-xl bg-[var(--ink-accent)] px-6 text-sm font-semibold text-[var(--ink-accent-fg)] hover:bg-[var(--ink-accent)] hover:opacity-90'
              render={<Link to='/sign-up' />}
            >
              {t('Get Started')}
            </Button>
            <Button
              variant='ghost'
              className='h-12 rounded-xl px-6 text-sm font-medium text-[var(--ink-fg)] hover:bg-[var(--ink-hover)] hover:text-[var(--ink-fg)]'
              render={<Link to='/pricing' />}
            >
              {t('View Pricing')}
            </Button>
          </div>
        </div>
      </div>
    </section>
  )
}
