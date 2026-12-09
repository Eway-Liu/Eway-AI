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
import { Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { SectionPageLayout } from '@/components/layout'
import {
  CardStaggerContainer,
  CardStaggerItem,
} from '@/components/page-transition'
import { Button } from '@/components/ui/button'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

import {
  useAnnouncements,
  useApiInfo,
  useDashboardContentVisibility,
  useFAQ,
} from '../../hooks/use-status-data'
import { AnnouncementsPanel } from './announcements-panel'
import { ApiInfoPanel } from './api-info-panel'
import { FAQPanel } from './faq-panel'
import { SpendLedger } from './spend-ledger'
import { SubscriptionQuotaCard } from './subscription-quota-card'
import { UptimePanel } from './uptime-panel'

export function OverviewDashboard() {
  const { t } = useTranslation()
  const { items: apiInfoItems } = useApiInfo()
  const { items: announcementItems } = useAnnouncements()
  const { items: faqItems } = useFAQ()
  const visibility = useDashboardContentVisibility()
  const userRole = useAuthStore((state) => state.auth.user?.role)
  const isAdmin = Boolean(userRole && userRole >= ROLE.ADMIN)

  const showApiInfoPanel = visibility.apiInfo && apiInfoItems.length > 0
  const showAnnouncementsPanel =
    visibility.announcements && announcementItems.length > 0
  const showFAQPanel = visibility.faq && faqItems.length > 0
  const showInfoPanels =
    visibility.uptimeKuma || showApiInfoPanel || showFAQPanel

  return (
    <SectionPageLayout>
      <SectionPageLayout.Title>{t('Overview')}</SectionPageLayout.Title>
      {isAdmin && (
        <SectionPageLayout.Actions>
          <Button
            variant='outline'
            size='sm'
            render={
              <Link to='/dashboard/$section' params={{ section: 'users' }} />
            }
          >
            <Users data-icon='inline-start' />
            {t('User Analytics')}
          </Button>
        </SectionPageLayout.Actions>
      )}
      <SectionPageLayout.Content>
        <div className='flex flex-col gap-4'>
          {showAnnouncementsPanel && <AnnouncementsPanel />}

          <SubscriptionQuotaCard />

          <SpendLedger />

          {showInfoPanels && (
            <CardStaggerContainer className='grid grid-cols-1 items-start gap-4 lg:grid-cols-2 2xl:grid-cols-3'>
              {visibility.uptimeKuma && (
                <CardStaggerItem className='empty:hidden'>
                  <UptimePanel />
                </CardStaggerItem>
              )}
              {showApiInfoPanel && (
                <CardStaggerItem>
                  <ApiInfoPanel />
                </CardStaggerItem>
              )}
              {showFAQPanel && (
                <CardStaggerItem>
                  <FAQPanel />
                </CardStaggerItem>
              )}
            </CardStaggerContainer>
          )}
        </div>
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}
