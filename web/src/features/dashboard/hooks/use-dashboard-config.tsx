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
  Hash,
  Coins,
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  Upload,
  type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { IconBadgeTone } from '@/components/ui/icon-badge'

export type ModelStatKey =
  | 'count'
  | 'quota'
  | 'promptTokens'
  | 'completionTokens'
  | 'cacheRead'
  | 'cacheCreation'

interface StatCardConfig {
  key: ModelStatKey
  title: string
  icon: LucideIcon
  iconTone: IconBadgeTone
}

export function useModelStatCardsConfig(): StatCardConfig[] {
  const { t } = useTranslation()

  return [
    { key: 'count', title: t('Call count'), icon: Hash, iconTone: 'info' },
    {
      key: 'quota',
      title: t('Consumed quota'),
      icon: Coins,
      iconTone: 'success',
    },
    {
      key: 'promptTokens',
      title: t('Input Tokens'),
      icon: ArrowDownLeft,
      iconTone: 'chart-4',
    },
    {
      key: 'completionTokens',
      title: t('Output Tokens'),
      icon: ArrowUpRight,
      iconTone: 'chart-2',
    },
    {
      key: 'cacheRead',
      title: t('Cache Read'),
      icon: Download,
      iconTone: 'chart-3',
    },
    {
      key: 'cacheCreation',
      title: t('Cache Write'),
      icon: Upload,
      iconTone: 'chart-5',
    },
  ]
}
