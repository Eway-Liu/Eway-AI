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
  Code,
  DollarSign,
  Gauge,
  Globe,
  Shield,
  Users,
  type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

export function Features() {
  const { t } = useTranslation()
  const features: { icon: LucideIcon; title: string; desc: string }[] = [
    {
      icon: Code,
      title: t('Developer Friendly'),
      desc: t('Compatible API routes for common AI application workflows'),
    },
    {
      icon: Gauge,
      title: t('High Performance'),
      desc: t('Support for high concurrency with automatic load balancing'),
    },
    {
      icon: DollarSign,
      title: t('Transparent Billing'),
      desc: t('Pay-as-you-go with real-time usage monitoring'),
    },
    {
      icon: Shield,
      title: t('Secure & Reliable'),
      desc: t(
        'Enterprise-grade security with comprehensive permission management'
      ),
    },
    {
      icon: Users,
      title: t('Team Collaboration'),
      desc: t('Multi-user management with flexible permission allocation'),
    },
    {
      icon: Globe,
      title: t('Global Coverage'),
      desc: t('Multi-region deployment for stable global access'),
    },
  ]

  return (
    <section className='relative z-10 px-6 py-24 md:py-32'>
      <div className='mx-auto grid max-w-6xl gap-12 lg:grid-cols-12 lg:gap-10'>
        <h2 className='text-3xl leading-tight font-bold tracking-tight text-balance md:text-4xl lg:col-span-4'>
          {t('What the gateway handles for you')}
        </h2>
        <ul className='grid gap-x-10 sm:grid-cols-2 lg:col-span-8'>
          {features.map((feature) => (
            <li
              key={feature.title}
              className='border-border/70 flex gap-4 border-t py-7'
            >
              <feature.icon
                className='text-primary mt-0.5 size-5 shrink-0'
                strokeWidth={1.75}
                aria-hidden='true'
              />
              <div>
                <h3 className='text-base font-semibold'>{feature.title}</h3>
                <p className='text-muted-foreground mt-1.5 text-sm leading-relaxed'>
                  {feature.desc}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
