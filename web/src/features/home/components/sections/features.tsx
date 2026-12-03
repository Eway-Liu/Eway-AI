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
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { getLobeIcon } from '@/lib/lobe-icon'
import { cn } from '@/lib/utils'

const ROUTES = [
  '/v1/chat/completions',
  '/v1/responses',
  '/v1/messages',
  '/v1beta/models/{model}:generateContent',
  '/v1/images/generations',
  '/v1/embeddings',
]

const USAGE_BARS = [38, 52, 44, 70, 58, 84, 66, 92, 74, 60, 88, 79].map(
  (height, month) => ({ month, height })
)

const CHANNEL_WEIGHTS = [
  { icon: 'OpenAI', weight: 60 },
  { icon: 'Azure.Color', weight: 30 },
  { icon: 'Claude.Color', weight: 10 },
]

interface FeatureCardProps {
  title: string
  desc: string
  className?: string
  children: ReactNode
}

function FeatureCard(props: FeatureCardProps) {
  return (
    <li
      className={cn(
        'border-border/70 bg-card flex flex-col justify-between gap-8 overflow-hidden rounded-3xl border p-7 md:p-8',
        props.className
      )}
    >
      <div aria-hidden='true'>{props.children}</div>
      <div>
        <h3 className='text-lg font-semibold tracking-tight'>{props.title}</h3>
        <p className='text-muted-foreground mt-2 max-w-sm text-sm leading-relaxed'>
          {props.desc}
        </p>
      </div>
    </li>
  )
}

export function Features() {
  const { t } = useTranslation()

  return (
    <section className='relative z-10 px-6 pt-20 pb-24 md:pt-28 md:pb-32'>
      <div className='mx-auto max-w-6xl'>
        <h2 className='max-w-2xl text-3xl leading-tight font-bold tracking-tight text-balance md:text-5xl'>
          {t('Let me handle these for you')}
        </h2>

        <ul className='mt-14 grid gap-4 md:grid-cols-3'>
          <FeatureCard
            className='md:col-span-2'
            title={t('Developer Friendly')}
            desc={t(
              'Compatible API routes for common AI application workflows'
            )}
          >
            <div className='flex flex-wrap gap-2'>
              {ROUTES.map((route) => (
                <span
                  key={route}
                  className='bg-muted text-foreground/75 rounded-lg px-3 py-2 font-mono text-xs'
                >
                  {route}
                </span>
              ))}
            </div>
          </FeatureCard>

          <FeatureCard
            title={t('Transparent Billing')}
            desc={t('Pay-as-you-go with real-time usage monitoring')}
          >
            <div className='flex h-28 items-end gap-1.5'>
              {USAGE_BARS.map((bar) => (
                <div
                  key={bar.month}
                  className={cn(
                    'flex-1 rounded-t-md',
                    bar.month === USAGE_BARS.length - 5
                      ? 'bg-primary'
                      : 'bg-primary/20'
                  )}
                  style={{ height: `${bar.height}%` }}
                />
              ))}
            </div>
          </FeatureCard>

          <FeatureCard
            title={t('High Performance')}
            desc={t(
              'Support for high concurrency with automatic load balancing'
            )}
          >
            <div className='space-y-3'>
              {CHANNEL_WEIGHTS.map((channel) => (
                <div key={channel.icon} className='flex items-center gap-3'>
                  <span className='bg-muted flex size-8 shrink-0 items-center justify-center rounded-lg'>
                    {getLobeIcon(channel.icon, 18)}
                  </span>
                  <div className='bg-muted h-2 flex-1 overflow-hidden rounded-full'>
                    <div
                      className='bg-primary h-full rounded-full'
                      style={{ width: `${channel.weight}%` }}
                    />
                  </div>
                  <span className='text-muted-foreground w-9 text-right font-mono text-xs tabular-nums'>
                    {channel.weight}%
                  </span>
                </div>
              ))}
            </div>
          </FeatureCard>

          <FeatureCard
            title={t('Secure & Reliable')}
            desc={t(
              'Enterprise-grade security with comprehensive permission management'
            )}
          >
            <div className='bg-muted rounded-2xl p-4'>
              <div className='flex items-center justify-between font-mono text-sm'>
                <span>sk-••••••••3f9a</span>
                <span className='size-2 rounded-full bg-emerald-500' />
              </div>
              <div className='bg-background mt-4 h-2 overflow-hidden rounded-full'>
                <div className='bg-primary h-full w-[72%] rounded-full' />
              </div>
            </div>
          </FeatureCard>

          <FeatureCard
            title={t('Team Collaboration')}
            desc={t(
              'Multi-user management with flexible permission allocation'
            )}
          >
            <div className='space-y-3'>
              {[
                { role: t('Super Admin'), level: 3 },
                { role: t('Admin'), level: 2 },
                { role: t('Common User'), level: 1 },
              ].map((member) => (
                <div key={member.role} className='flex items-center gap-3'>
                  <span className='bg-primary/15 text-primary flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold'>
                    {member.role.slice(0, 1)}
                  </span>
                  <span className='flex-1 truncate text-sm'>{member.role}</span>
                  <span className='flex gap-1'>
                    {[1, 2, 3].map((step) => (
                      <span
                        key={step}
                        className={cn(
                          'h-2 w-5 rounded-full',
                          step <= member.level ? 'bg-primary' : 'bg-muted'
                        )}
                      />
                    ))}
                  </span>
                </div>
              ))}
            </div>
          </FeatureCard>
        </ul>
      </div>
    </section>
  )
}
