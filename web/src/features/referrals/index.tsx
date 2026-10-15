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
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { SectionPageLayout } from '@/components/layout'
import { Button } from '@/components/ui/button'
import { getTopupInfo } from '@/features/wallet/api'
import { AffiliateRewardsCard } from '@/features/wallet/components/affiliate-rewards-card'
import { TransferDialog } from '@/features/wallet/components/dialogs/transfer-dialog'
import { useAffiliate } from '@/features/wallet/hooks/use-affiliate'
import type { UserWalletData } from '@/features/wallet/types'
import { getSelf } from '@/lib/api'
import { handleServerError } from '@/lib/handle-server-error'
import { requireServerSuccess } from '@/lib/server-error-message'

export function Referrals() {
  const { t } = useTranslation()
  const [user, setUser] = useState<UserWalletData | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [complianceConfirmed, setComplianceConfirmed] = useState(false)
  const [transferOpen, setTransferOpen] = useState(false)
  const {
    affiliateCode,
    affiliateLink,
    loading: affiliateLoading,
    transferQuota,
    transferring,
    refetch: refetchAffiliate,
  } = useAffiliate()
  const fetchUser = useCallback(async () => {
    setLoading(true)
    setFailed(false)
    setComplianceConfirmed(false)
    try {
      const response = requireServerSuccess(await getSelf())
      if (!response.data) throw new Error('Failed to fetch user data')
      const data = response.data as UserWalletData
      setUser(data)
      if (data.aff_quota > 0) {
        const info = requireServerSuccess(await getTopupInfo())
        setComplianceConfirmed(
          info.data != null && info.data.payment_compliance_confirmed !== false
        )
      }
    } catch (error) {
      setFailed(true)
      handleServerError(error)
    } finally {
      setLoading(false)
    }
  }, [])
  useEffect(() => {
    void fetchUser()
  }, [fetchUser])
  const handleTransfer = async (amount: number) => {
    const success = await transferQuota(amount)
    if (success) await fetchUser()
    return success
  }
  return (
    <>
      <SectionPageLayout>
        <SectionPageLayout.Title>
          {t('Referral Program')}
        </SectionPageLayout.Title>
        <SectionPageLayout.Content>
          <div className='mx-auto w-full max-w-5xl'>
            {failed || (!affiliateLoading && !affiliateCode) ? (
              <Button
                variant='outline'
                onClick={() => {
                  void fetchUser()
                  if (!affiliateCode) void refetchAffiliate()
                }}
              >
                {t('Retry')}
              </Button>
            ) : (
              <AffiliateRewardsCard
                user={user}
                affiliateCode={affiliateCode}
                affiliateLink={affiliateLink}
                onTransfer={() => setTransferOpen(true)}
                complianceConfirmed={
                  (user?.aff_quota ?? 0) === 0 || complianceConfirmed
                }
                loading={loading || affiliateLoading}
              />
            )}
          </div>
        </SectionPageLayout.Content>
      </SectionPageLayout>
      <TransferDialog
        open={transferOpen}
        onOpenChange={setTransferOpen}
        onConfirm={handleTransfer}
        availableQuota={user?.aff_quota ?? 0}
        transferring={transferring}
      />
    </>
  )
}
