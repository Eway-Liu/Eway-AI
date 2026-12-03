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
import type { CSSProperties } from 'react'

import { useSystemConfig } from '@/hooks/use-system-config'
import { getLobeIcon } from '@/lib/lobe-icon'

interface OrbitRing {
  radius: number
  /** Bubble diameter as a percentage of the orbit's width */
  bubbleSize: number
  dim?: boolean
  duration: string
  reverse?: boolean
  icons: string[]
}

const RINGS: OrbitRing[] = [
  {
    radius: 27,
    bubbleSize: 13,
    duration: '70s',
    icons: ['OpenAI', 'Claude.Color', 'Gemini.Color', 'DeepSeek.Color'],
  },
  {
    radius: 45,
    bubbleSize: 10,
    dim: true,
    duration: '110s',
    reverse: true,
    icons: [
      'Qwen.Color',
      'Doubao.Color',
      'Kimi',
      'Grok',
      'Zhipu.Color',
      'Mistral.Color',
      'Meta.Color',
      'Minimax.Color',
    ],
  },
]

/**
 * Decorative visual: the gateway at the centre with model providers orbiting it.
 */
export function ModelOrbit() {
  const { logo } = useSystemConfig()

  return (
    <div
      aria-hidden='true'
      className='relative mx-auto aspect-square w-full max-w-[30rem]'
    >
      <div className='absolute inset-[18%] rounded-full bg-[radial-gradient(circle,rgb(224_185_140/0.28),transparent_70%)] blur-2xl' />

      {RINGS.map((ring) => (
        <div
          key={ring.radius}
          className='home-orbit-ring absolute inset-0'
          data-reverse={ring.reverse ? '' : undefined}
          style={{ '--orbit-duration': ring.duration } as CSSProperties}
        >
          <div
            className='absolute rounded-full border border-[var(--ink-line)]'
            style={{
              inset: `${50 - ring.radius}%`,
            }}
          />
          {ring.icons.map((icon, index) => {
            const angle =
              (index / ring.icons.length) * 2 * Math.PI - Math.PI / 2
            return (
              <div
                key={icon}
                className='absolute aspect-square -translate-x-1/2 -translate-y-1/2'
                style={{
                  left: `${50 + ring.radius * Math.cos(angle)}%`,
                  top: `${50 + ring.radius * Math.sin(angle)}%`,
                  width: `${ring.bubbleSize}%`,
                }}
              >
                <div
                  className={`home-orbit-upright flex size-full items-center justify-center rounded-full border border-[var(--ink-line)] bg-[var(--ink-raised)] text-[var(--ink-fg)] shadow-[0_8px_24px_rgb(0_0_0/0.35)] [&_img]:size-[50%] [&_svg]:size-[50%] ${ring.dim ? 'opacity-80' : ''}`}
                >
                  {getLobeIcon(icon, 24)}
                </div>
              </div>
            )
          })}
        </div>
      ))}

      <div className='absolute top-1/2 left-1/2 flex aspect-square w-[24%] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-[26%] bg-[var(--ink-fg)] shadow-[0_0_0_10px_rgb(224_185_140/0.12),0_20px_50px_rgb(0_0_0/0.45)]'>
        <img src={logo} alt='' className='size-[58%] object-contain' />
      </div>
    </div>
  )
}
