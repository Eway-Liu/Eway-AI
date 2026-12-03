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
import { Link } from '@tanstack/react-router'
import { BookOpen } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { Button } from '@/components/ui/button'
import { useStatus } from '@/hooks/use-status'

import { HeroTerminalDemo } from '../hero-terminal-demo'

interface HeroProps {
  className?: string
  isAuthenticated?: boolean
}

const SUPPORTED_APPS = [
  { name: 'Cherry Studio', href: 'https://cherry-ai.com' },
  { name: 'CC Switch', href: 'https://ccswitch.io' },
] as const

export function Hero(props: HeroProps) {
  const { t } = useTranslation()
  const { status } = useStatus()
  const docsUrl =
    (status?.docs_link as string | undefined) || 'https://docs.newapi.pro'
  const serverAddress =
    (status?.server_address as string | undefined) ||
    (typeof window === 'undefined' ? '' : window.location.origin)
  const baseUrl = `${serverAddress.replace(/\/+$/, '')}/v1`
  const docsIsExternal = docsUrl.startsWith('http')

  return (
    <section className='relative z-10 px-6 pt-20 pb-20 md:pt-28 md:pb-28'>
      <div className='mx-auto grid max-w-6xl grid-cols-1 items-center gap-14 lg:grid-cols-12 lg:gap-10'>
        <div className='flex flex-col items-start lg:col-span-6'>
          <h1
            className='landing-animate-fade-up text-[clamp(2.5rem,6vw,4.25rem)] leading-[1.05] font-bold tracking-[-0.03em] text-balance'
            style={{ animationDelay: '0ms' }}
          >
            {t('One base URL for every model')}
          </h1>
          <p
            className='landing-animate-fade-up text-muted-foreground mt-6 max-w-[34rem] text-base leading-relaxed md:text-lg'
            style={{ animationDelay: '80ms' }}
          >
            {t(
              'Point your existing SDK or app at this address. Keys, quotas, routing and billing are handled by the gateway.'
            )}
          </p>

          <div
            className='landing-animate-fade-up border-border bg-card mt-9 flex w-full max-w-[34rem] items-center gap-3 rounded-xl border py-1.5 pr-1.5 pl-4 shadow-xs'
            style={{ animationDelay: '160ms' }}
          >
            <span className='text-muted-foreground hidden shrink-0 text-xs sm:inline'>
              {t('Your API base URL')}
            </span>
            <code
              className='text-foreground min-w-0 flex-1 truncate font-mono text-sm'
              data-testid='home-base-url'
            >
              {baseUrl}
            </code>
            <CopyButton value={baseUrl} variant='secondary' size='icon' />
          </div>

          <div
            className='landing-animate-fade-up mt-6 flex flex-wrap items-center gap-3'
            style={{ animationDelay: '220ms' }}
          >
            {props.isAuthenticated ? (
              <Button
                className='h-11 rounded-lg px-5 text-sm font-medium'
                render={<Link to='/dashboard' />}
              >
                {t('Go to Dashboard')}
              </Button>
            ) : (
              <>
                <Button
                  className='h-11 rounded-lg px-5 text-sm font-medium'
                  render={<Link to='/sign-up' />}
                >
                  {t('Get Started')}
                </Button>
                <Button
                  variant='outline'
                  className='h-11 rounded-lg px-5 text-sm font-medium'
                  render={<Link to='/pricing' />}
                >
                  {t('View Pricing')}
                </Button>
              </>
            )}
            <Button
              variant='ghost'
              className='text-muted-foreground hover:text-foreground h-11 gap-1.5 rounded-lg px-4 text-sm font-medium'
              render={
                docsIsExternal ? (
                  <a href={docsUrl} target='_blank' rel='noopener noreferrer' />
                ) : (
                  <Link to={docsUrl} />
                )
              }
            >
              <BookOpen className='size-4' aria-hidden='true' />
              {t('Docs')}
            </Button>
          </div>

          <div
            className='landing-animate-fade-up text-muted-foreground mt-10 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm'
            style={{ animationDelay: '280ms' }}
          >
            <span>{t('Supported Applications')}</span>
            {SUPPORTED_APPS.map((app) => (
              <a
                key={app.name}
                href={app.href}
                target='_blank'
                rel='noopener noreferrer'
                className='text-foreground/80 hover:text-foreground focus-visible:ring-ring inline-flex items-center gap-2 rounded-md font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-2'
              >
                {app.name === 'Cherry Studio' ? (
                  <CherryStudio.Color size={18} aria-hidden='true' />
                ) : (
                  <img
                    src='https://ccswitch.io/favicon.png'
                    alt=''
                    aria-hidden='true'
                    className='size-[18px] rounded object-contain'
                  />
                )}
                {app.name}
              </a>
            ))}
            <span className='text-muted-foreground/70'>{t('More Apps')}</span>
          </div>
        </div>

        <div
          className='landing-animate-fade-up flex w-full justify-center lg:col-span-6'
          style={{ animationDelay: '200ms' }}
        >
          <HeroTerminalDemo />
        </div>
      </div>
    </section>
  )
}
