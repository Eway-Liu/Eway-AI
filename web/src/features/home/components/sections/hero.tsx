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
import { BookOpen } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { Button } from '@/components/ui/button'
import { useStatus } from '@/hooks/use-status'

import { ModelOrbit } from '../model-orbit'

interface HeroProps {
  className?: string
  isAuthenticated?: boolean
}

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
    <section className='relative z-10 px-3 pt-20 sm:px-5 md:pt-24'>
      <div className='home-ink relative mx-auto max-w-[88rem] overflow-hidden rounded-[2rem] px-6 py-14 sm:px-10 md:py-20 lg:px-16'>
        <div
          aria-hidden='true'
          className='pointer-events-none absolute -top-40 -left-40 size-[36rem] rounded-full bg-[radial-gradient(circle,rgb(224_185_140/0.14),transparent_65%)]'
        />
        <div className='relative grid items-center gap-12 lg:grid-cols-[1.05fr_1fr] lg:gap-6'>
          <div className='flex flex-col items-start'>
            <h1
              className='landing-animate-fade-up text-[clamp(2.75rem,6.5vw,5rem)] leading-[1.02] font-bold tracking-[-0.035em] text-balance'
              style={{ animationDelay: '0ms' }}
            >
              {t('One base URL for every model')}
            </h1>
            <p
              className='landing-animate-fade-up mt-6 max-w-[32rem] text-base leading-relaxed text-[var(--ink-muted)] md:text-lg'
              style={{ animationDelay: '80ms' }}
            >
              {t(
                'Point your existing SDK or app at this address. Keys, quotas, routing and billing are handled by the gateway.'
              )}
            </p>

            <div
              className='landing-animate-fade-up mt-9 flex w-full max-w-[32rem] items-center gap-3 rounded-2xl border border-[var(--ink-line)] bg-[var(--ink-raised)] py-2 pr-2 pl-5'
              style={{ animationDelay: '160ms' }}
            >
              <code
                className='min-w-0 flex-1 truncate font-mono text-sm text-[var(--ink-fg)]'
                data-testid='home-base-url'
              >
                {baseUrl}
              </code>
              <CopyButton
                value={baseUrl}
                className='text-[var(--ink-fg)] hover:bg-white/10 hover:text-[var(--ink-fg)]'
              />
            </div>

            <div
              className='landing-animate-fade-up mt-6 flex flex-wrap items-center gap-3'
              style={{ animationDelay: '220ms' }}
            >
              <Button
                className='h-12 rounded-xl bg-[var(--ink-accent)] px-6 text-sm font-semibold text-[var(--ink-bg)] hover:bg-[var(--ink-fg)]'
                render={
                  <Link
                    to={props.isAuthenticated ? '/dashboard' : '/sign-up'}
                  />
                }
              >
                {props.isAuthenticated
                  ? t('Go to Dashboard')
                  : t('Get Started')}
              </Button>
              <Button
                variant='ghost'
                className='h-12 gap-2 rounded-xl px-5 text-sm font-medium text-[var(--ink-fg)] hover:bg-white/10 hover:text-[var(--ink-fg)]'
                render={
                  docsIsExternal ? (
                    <a
                      href={docsUrl}
                      target='_blank'
                      rel='noopener noreferrer'
                    />
                  ) : (
                    <Link to={docsUrl} />
                  )
                }
              >
                <BookOpen className='size-4' aria-hidden='true' />
                {t('Docs')}
              </Button>
            </div>
          </div>

          <div
            className='landing-animate-fade-in'
            style={{ animationDelay: '200ms' }}
          >
            <ModelOrbit />
          </div>
        </div>
      </div>
    </section>
  )
}
