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
import { useTranslation } from 'react-i18next'

import { OUTCOME_REASON_LABELS } from '../../constants'
import type { LogAttemptError, LogOutcome } from '../../types'
import { DetailRow, DetailSection } from './log-detail-layout'

const preClassName =
  'bg-background/60 mt-1 max-h-48 overflow-y-auto rounded border p-2 font-mono text-xs leading-relaxed wrap-break-word whitespace-pre-wrap'

/**
 * The request's outcome with every recorded fact of its error, and for
 * admins the errors of each failed attempt. A success shows only when it
 * carries a reason, such as an output token limit.
 */
export function OutcomeSection(props: {
  outcome?: LogOutcome
  attempts?: LogAttemptError[]
}) {
  const { t } = useTranslation()
  const outcome = props.outcome
  const attempts = props.attempts ?? []
  const failed = outcome?.status === 'failure'
  if (!outcome || (!failed && !outcome.reason && attempts.length === 0)) {
    return null
  }
  const reasonLabel = outcome.reason
    ? OUTCOME_REASON_LABELS[outcome.reason]
    : undefined
  return (
    <DetailSection
      label={t('Request Outcome')}
      variant={failed ? 'danger' : 'default'}
    >
      <DetailRow
        label={t('Status')}
        value={failed ? t('Failed') : t('Success')}
      />
      {outcome.reason && (
        <DetailRow
          label={t('Reason')}
          value={
            reasonLabel
              ? `${t(reasonLabel)} (${outcome.reason})`
              : outcome.reason
          }
        />
      )}
      {outcome.error_code && (
        <DetailRow label={t('Error Code')} value={outcome.error_code} mono />
      )}
      {outcome.error_type && (
        <DetailRow label={t('Error Type')} value={outcome.error_type} mono />
      )}
      {outcome.upstream_type && (
        <DetailRow
          label={t('Upstream Type')}
          value={outcome.upstream_type}
          mono
        />
      )}
      {outcome.error_param && (
        <DetailRow
          label={t('Error Parameter')}
          value={outcome.error_param}
          mono
        />
      )}
      {outcome.status_code ? (
        <DetailRow
          label={t('Status Code')}
          value={String(outcome.status_code)}
          mono
        />
      ) : null}
      {outcome.message && <pre className={preClassName}>{outcome.message}</pre>}
      {outcome.cause && (
        <DetailRow
          label={t('Root Cause')}
          value={[
            outcome.cause.status_code,
            outcome.cause.error_code,
            outcome.cause.message,
          ]
            .filter(Boolean)
            .join(' · ')}
          mono
        />
      )}
      {attempts.length > 0 && (
        <>
          <DetailRow
            label={t('Failed Attempts')}
            value={String(attempts.length)}
          />
          <pre className={preClassName}>
            {JSON.stringify(attempts, null, 2)}
          </pre>
        </>
      )}
    </DetailSection>
  )
}
