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
import { getRouteApi, Link } from '@tanstack/react-router'
import { ArrowLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { SectionPageLayout } from '@/components/layout'
import { Button } from '@/components/ui/button'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

import { OverviewDashboard } from './components/overview/overview-dashboard'
import { UserSpend } from './components/users/user-spend'

const route = getRouteApi('/_authenticated/dashboard/$section')

function UserAnalytics() {
  const { t } = useTranslation()
  return (
    <SectionPageLayout>
      <SectionPageLayout.Title>{t('User Analytics')}</SectionPageLayout.Title>
      <SectionPageLayout.Actions>
        <Button
          variant='ghost'
          size='sm'
          render={
            <Link to='/dashboard/$section' params={{ section: 'overview' }} />
          }
        >
          <ArrowLeft data-icon='inline-start' />
          {t('Overview')}
        </Button>
      </SectionPageLayout.Actions>
      <SectionPageLayout.Content>
        <UserSpend />
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}

export function Dashboard() {
  const params = route.useParams()
  const userRole = useAuthStore((state) => state.auth.user?.role)
  // The route already redirects non-admins; this covers a role change while
  // the page is open.
  if (params.section === 'users' && userRole && userRole >= ROLE.ADMIN) {
    return <UserAnalytics />
  }
  return <OverviewDashboard />
}
