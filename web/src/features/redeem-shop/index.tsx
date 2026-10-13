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
/* oxlint-disable react/iframe-missing-sandbox -- The fixed cross-origin shop needs scripts and storage for checkout. */
import { ExternalLink } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { SectionPageLayout } from '@/components/layout/components/section-page-layout'
import { Button } from '@/components/ui/button'

const SHOP_URL = 'https://catfk.com/shop/VN2RQB7I'

export function RedeemShop() {
  const { t } = useTranslation()

  return (
    <SectionPageLayout fixedContent>
      <SectionPageLayout.Title>
        {t('Buy Redemption Codes')}
      </SectionPageLayout.Title>
      <SectionPageLayout.Actions>
        <Button
          variant='outline'
          nativeButton={false}
          render={
            <a
              role='link'
              href={SHOP_URL}
              target='_blank'
              rel='noopener noreferrer'
            />
          }
        >
          <ExternalLink aria-hidden='true' />
          {t('Open in new window')}
        </Button>
      </SectionPageLayout.Actions>
      <SectionPageLayout.Content>
        <iframe
          src={SHOP_URL}
          title={t('Buy Redemption Codes')}
          className='h-full w-full rounded-lg border bg-white'
          sandbox='allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation'
        />
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}
