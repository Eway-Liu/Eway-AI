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
import type { Row } from '@tanstack/react-table'
import {
  Trash2,
  Edit,
  Power,
  PowerOff,
  ExternalLink,
  ArrowRightLeft,
  Copy,
  Link,
  Loader2,
} from 'lucide-react'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { DataTableRowActionMenu } from '@/components/data-table/core/row-action-menu'
import { Button } from '@/components/ui/button'
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuShortcut,
} from '@/components/ui/dropdown-menu'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { useChatPresets } from '@/features/chat/hooks/use-chat-presets'
import { resolveChatUrl, type ChatPreset } from '@/features/chat/lib/chat-links'
import { sendToFluent } from '@/features/chat/lib/send-to-fluent'
import { useStatus } from '@/hooks/use-status'
import { getUserModels } from '@/lib/api'
import { encodeChannelConnectionInfo } from '@/lib/channel-connection-info'
import { copyToClipboard } from '@/lib/copy-to-clipboard'
import { handleServerError } from '@/lib/handle-server-error'
import { useAuthStore } from '@/stores/auth-store'

import { updateApiKeyStatus } from '../api'
import { API_KEY_STATUS, ERROR_MESSAGES, SUCCESS_MESSAGES } from '../constants'
import { getTokenServerAddress, fetchTokenModels } from '../lib/api-key-links'
import { fetchCockpitToolsURL } from '../lib/cockpit-tools'
import { buildAstrLinkImportUrl, getAstrLinkModelGroups } from '../lib'
import { apiKeySchema } from '../types'
import { useApiKeys } from './api-keys-provider'

type DataTableRowActionsProps<TData> = {
  row: Row<TData>
}

export function DataTableRowActions<TData>({
  row,
}: DataTableRowActionsProps<TData>) {
  const { t } = useTranslation()
  const apiKey = apiKeySchema.parse(row.original)
  const {
    setOpen,
    setCurrentRow,
    triggerRefresh,
    setResolvedKey,
    resolveRealKey,
    loadingKeys,
  } = useApiKeys()
  const isEnabled = apiKey.status === API_KEY_STATUS.ENABLED
  const isClaudeGroup = ['cc-lite', 'cc', 'cc-pro', 'cc-promax'].includes(
    apiKey.group?.trim().toLowerCase() ?? ''
  )
  const { status } = useStatus()
  const { chatPresets, serverAddress } = useChatPresets()
  const userGroup = useAuthStore((s) => s.auth.user?.group) ?? ''
  const [isTogglingStatus, setIsTogglingStatus] = useState(false)
  const [isCockpitImporting, setIsCockpitImporting] = useState(false)
  const [isConnectionCopying, setIsConnectionCopying] = useState(false)
  const [isOpeningAstrLink, setIsOpeningAstrLink] = useState(false)
  const isRealKeyLoading = Boolean(loadingKeys[apiKey.id])

  const systemName =
    (typeof status?.system_name === 'string' && status.system_name) ||
    (typeof status?.data?.system_name === 'string' &&
      status.data.system_name) ||
    ''

  const hasChatPresets = chatPresets.length > 0
  const toggleLabel = isEnabled ? t('Disable') : t('Enable')

  const handleOpenAstrLink = useCallback(async () => {
    if (isOpeningAstrLink) return
    setIsOpeningAstrLink(true)
    try {
      const hasExplicitLimits =
        apiKey.model_limits_enabled &&
        Boolean(apiKey.model_limits?.split(',').some((item) => item.trim()))

      let modelsPromise: Promise<string[]>
      if (hasExplicitLimits) {
        modelsPromise = Promise.resolve([])
      } else {
        const groups = getAstrLinkModelGroups({
          tokenGroup: apiKey.group,
          autoGroups: apiKey.auto_groups,
          userGroup,
        })
        const request =
          groups === null
            ? getUserModels().then((res) => [res])
            : Promise.all(groups.map((group) => getUserModels(group)))
        modelsPromise = request
          .then((results) =>
            results.flatMap((res) =>
              res.success && Array.isArray(res.data) ? res.data : []
            )
          )
          .catch(() => [])
      }

      const [realKey, fetchedModels] = await Promise.all([
        resolveRealKey(apiKey.id),
        modelsPromise,
      ])
      if (!realKey) return

      const fallbackOrigin =
        typeof window !== 'undefined' ? window.location.origin : undefined
      const astrLinkUrl = buildAstrLinkImportUrl({
        serverAddress,
        apiKey: realKey,
        systemName,
        tokenName: apiKey.name,
        models: fetchedModels,
        modelLimitsEnabled: apiKey.model_limits_enabled,
        modelLimits: apiKey.model_limits,
        fallbackOrigin,
      })

      if (!astrLinkUrl) {
        toast.error(
          t('Invalid AstrLink import link. Please contact your administrator.')
        )
        return
      }

      if (typeof window === 'undefined') return

      try {
        window.open(astrLinkUrl, '_blank', 'noopener')
      } catch {
        window.location.href = astrLinkUrl
      }
    } finally {
      setIsOpeningAstrLink(false)
    }
  }, [
    isOpeningAstrLink,
    resolveRealKey,
    apiKey.id,
    apiKey.name,
    apiKey.group,
    apiKey.auto_groups,
    apiKey.model_limits_enabled,
    apiKey.model_limits,
    userGroup,
    serverAddress,
    systemName,
    t,
  ])

  const handleOpenChatPreset = useCallback(
    async (preset: ChatPreset) => {
      const realKey = await resolveRealKey(apiKey.id)
      if (!realKey) return

      if (preset.type === 'fluent') {
        const success = sendToFluent(realKey, serverAddress)
        if (success) {
          toast.success(t('Sent the API key to FluentRead.'))
        } else {
          toast.info(
            t(
              'FluentRead extension not detected. Please ensure it is installed and active.'
            )
          )
        }
        return
      }

      const resolvedUrl = resolveChatUrl({
        template: preset.url,
        apiKey: realKey,
        serverAddress,
      })

      if (!resolvedUrl) {
        toast.error(t('Invalid chat link. Please contact your administrator.'))
        return
      }

      if (typeof window === 'undefined') return

      try {
        window.open(resolvedUrl, '_blank', 'noopener')
      } catch {
        window.location.href = resolvedUrl
      }
    },
    [resolveRealKey, apiKey.id, serverAddress, t]
  )

  const handleToggleStatus = async (
    event?: React.MouseEvent<HTMLButtonElement>
  ) => {
    event?.stopPropagation()
    const newStatus = isEnabled
      ? API_KEY_STATUS.DISABLED
      : API_KEY_STATUS.ENABLED

    setIsTogglingStatus(true)
    try {
      const result = await updateApiKeyStatus(apiKey.id, newStatus)
      if (result.success) {
        const message = isEnabled
          ? t(SUCCESS_MESSAGES.API_KEY_DISABLED)
          : t(SUCCESS_MESSAGES.API_KEY_ENABLED)
        toast.success(message)
        triggerRefresh()
      } else {
        handleServerError(result, t(ERROR_MESSAGES.STATUS_UPDATE_FAILED))
      }
    } catch (error) {
      handleServerError(error, t(ERROR_MESSAGES.UNEXPECTED))
    } finally {
      setIsTogglingStatus(false)
    }
  }

  let statusIcon = <Power className='size-4' />
  if (isTogglingStatus) {
    statusIcon = <Loader2 className='size-4 animate-spin' />
  } else if (isEnabled) {
    statusIcon = <PowerOff className='size-4' />
  }

  return (
    <div className='-ml-1.5 flex items-center gap-1'>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant='ghost'
              size='icon-sm'
              onClick={handleToggleStatus}
              disabled={isTogglingStatus}
              aria-label={toggleLabel}
              className={
                isEnabled
                  ? 'text-destructive hover:text-destructive'
                  : 'text-success hover:text-success'
              }
            />
          }
        >
          {statusIcon}
        </TooltipTrigger>
        <TooltipContent>{toggleLabel}</TooltipContent>
      </Tooltip>

      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant='ghost'
              size='icon-sm'
              onClick={() => {
                setCurrentRow(apiKey)
                setOpen('update')
              }}
              aria-label={t('Edit')}
            />
          }
        >
          <Edit />
        </TooltipTrigger>
        <TooltipContent>{t('Edit')}</TooltipContent>
      </Tooltip>

      <DataTableRowActionMenu
        ariaLabel={t('Open menu')}
        contentClassName='w-[200px]'
        modal={false}
      >
        <DropdownMenuItem
          disabled={isRealKeyLoading}
          onClick={async () => {
            const realKey = await resolveRealKey(apiKey.id)
            if (!realKey) return
            const ok = await copyToClipboard(realKey)
            if (ok) toast.success(t('Copied'))
          }}
        >
          {t('Copy Key')}
          <DropdownMenuShortcut>
            <Copy size={16} />
          </DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={isRealKeyLoading || isConnectionCopying}
          onClick={async () => {
            setIsConnectionCopying(true)
            try {
              const realKey = await resolveRealKey(apiKey.id)
              if (!realKey) return
              const models = await fetchTokenModels(realKey)
              const connStr = encodeChannelConnectionInfo(
                realKey,
                getTokenServerAddress(models)
              )
              const ok = await copyToClipboard(connStr)
              if (ok) toast.success(t('Copied'))
            } catch (error) {
              handleServerError(error)
            } finally {
              setIsConnectionCopying(false)
            }
          }}
        >
          {t('Copy Connection Info')}
          <DropdownMenuShortcut>
            <Link size={16} />
          </DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={isRealKeyLoading || !isEnabled || isClaudeGroup}
          onClick={async () => {
            if (isClaudeGroup) return
            const realKey = await resolveRealKey(apiKey.id)
            if (!realKey) return
            setResolvedKey(realKey)
            setCurrentRow(apiKey)
            setOpen('codex-setup')
          }}
        >
          {t('Codex one-click setup')}
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={isRealKeyLoading || isOpeningAstrLink}
          onClick={handleOpenAstrLink}
        >
          {t('AstrLink')}
          <DropdownMenuShortcut>
            <ExternalLink size={16} aria-hidden='true' />
          </DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={isRealKeyLoading}
          onClick={async () => {
            const realKey = await resolveRealKey(apiKey.id)
            if (!realKey) return
            setResolvedKey(realKey)
            setCurrentRow(apiKey)
            setOpen('cc-switch')
          }}
        >
          {t('CC Switch')}
          <DropdownMenuShortcut>
            <ArrowRightLeft size={16} />
          </DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={isRealKeyLoading || isCockpitImporting}
          onClick={async () => {
            setIsCockpitImporting(true)
            try {
              const realKey = await resolveRealKey(apiKey.id)
              if (!realKey) return
              const url = await fetchCockpitToolsURL(realKey, apiKey.name)
              if (new URL(url).searchParams.get('provider') === 'claude') {
                // Cockpit 1.3.57 can import Claude JSON but does not consume external links.
                const account = new URL(url).searchParams.get('token')
                if (!account) {
                  throw new Error('Missing Claude import configuration')
                }
                const fileUrl = URL.createObjectURL(
                  new Blob([account], { type: 'application/json' })
                )
                const link = document.createElement('a')
                link.href = fileUrl
                link.download = 'cockpit-claude-code.json'
                document.body.appendChild(link)
                link.click()
                link.remove()
                setTimeout(() => URL.revokeObjectURL(fileUrl), 1000)
                toast.info(
                  t(
                    'Claude Code configuration downloaded. Import the JSON file in Cockpit Tools > Claude Code > Add account. The file contains your API key.'
                  )
                )
                return
              }
              window.location.href = url
            } catch (error) {
              handleServerError(error)
            } finally {
              setIsCockpitImporting(false)
            }
          }}
        >
          {t('Cockpit Tools')}
          <DropdownMenuShortcut>
            <ExternalLink size={16} />
          </DropdownMenuShortcut>
        </DropdownMenuItem>
        {hasChatPresets && (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>{t('Chat')}</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              {chatPresets.map((preset) => (
                <DropdownMenuItem
                  key={preset.id}
                  onClick={() => handleOpenChatPreset(preset)}
                >
                  {preset.name}
                  {preset.type !== 'web' && (
                    <DropdownMenuShortcut>
                      <ExternalLink size={16} />
                    </DropdownMenuShortcut>
                  )}
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={() => {
            setCurrentRow(apiKey)
            setOpen('delete')
          }}
          className='text-destructive focus:text-destructive'
        >
          {t('Delete')}
          <DropdownMenuShortcut>
            <Trash2 size={16} />
          </DropdownMenuShortcut>
        </DropdownMenuItem>
      </DataTableRowActionMenu>
    </div>
  )
}
