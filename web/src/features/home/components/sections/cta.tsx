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
    <section className='relative z-10 px-6 py-20 md:py-28'>
      <div className='bg-primary text-primary-foreground mx-auto flex max-w-6xl flex-col gap-8 rounded-2xl px-8 py-12 md:flex-row md:items-end md:justify-between md:px-14 md:py-16'>
        <div className='max-w-xl'>
          <h2 className='text-3xl leading-tight font-bold tracking-tight text-balance md:text-4xl'>
            {t('Ready to simplify your AI integration?')}
          </h2>
          <p className='text-primary-foreground/80 mt-4 text-base leading-relaxed'>
            {t(
              'Deploy your own gateway and start routing requests through your configured upstream services.'
            )}
          </p>
        </div>
        <div className='flex shrink-0 flex-wrap gap-3'>
          <Button
            variant='secondary'
            className='h-11 rounded-lg px-5 text-sm font-medium'
            render={<Link to='/sign-up' />}
          >
            {t('Get Started')}
          </Button>
          <Button
            variant='ghost'
            className='text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground h-11 rounded-lg px-5 text-sm font-medium'
            render={<Link to='/pricing' />}
          >
            {t('View Pricing')}
          </Button>
        </div>
      </div>
    </section>
  )
}
