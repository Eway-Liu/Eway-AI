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
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { CodeBlock } from '@/components/ai-elements/code-block'
import { CopyButton } from '@/components/copy-button'
import { Dialog } from '@/components/dialog'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Combobox } from '@/components/ui/combobox'
import { Label } from '@/components/ui/label'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'

import { fetchTokenModels } from '../../lib/api-key-links'
import {
  buildCodexSetupScript,
  type CodexSetupPlatform,
} from '../../lib/codex-setup'

interface Props {
  onOpenChange: (open: boolean) => void
  tokenKey: string
  tokenId: number
}

export function CodexSetupDialog(props: Props) {
  const { t } = useTranslation()
  const [platform, setPlatform] = useState<CodexSetupPlatform>('unix')
  const [selectedModel, setSelectedModel] = useState('')
  const query = useQuery({
    queryKey: ['codex-setup-models', props.tokenId],
    queryFn: () => fetchTokenModels(props.tokenKey),
    gcTime: 0,
    retry: false,
    meta: { errorToast: false },
  })
  const models = query.data ?? []
  const model = selectedModel || models[0] || ''
  let script = ''
  let invalidConfig = false
  if (model && query.isSuccess) {
    try {
      script = buildCodexSetupScript(props.tokenKey, model, models, platform)
    } catch {
      invalidConfig = true
    }
  }
  const filename =
    platform === 'unix' ? 'new-api-codex-config.sh' : 'new-api-codex-config.ps1'

  return (
    <Dialog
      open
      onOpenChange={props.onOpenChange}
      title={t('Codex one-click setup')}
      description={t(
        'Install Codex first. The script replaces config.toml and auth.json after backing them up. Close Codex before running it, then restart Codex.'
      )}
      contentClassName='sm:max-w-3xl'
      bodyClassName='space-y-4'
      footer={
        <Button variant='outline' onClick={() => props.onOpenChange(false)}>
          {t('Close')}
        </Button>
      }
    >
      <Alert>
        <AlertDescription>
          {t(
            'This script contains your API key. Run it only on your own computer, do not share or commit it, and delete it after use.'
          )}
        </AlertDescription>
      </Alert>
      <Tabs
        value={platform}
        onValueChange={(value) => setPlatform(value as CodexSetupPlatform)}
      >
        <TabsList className='w-full' aria-label={t('Operating system')}>
          <TabsTrigger value='unix'>macOS / Linux</TabsTrigger>
          <TabsTrigger value='windows'>Windows</TabsTrigger>
        </TabsList>
      </Tabs>
      {query.isPending && <p role='status'>{t('Loading...')}</p>}
      {query.isError && (
        <Alert variant='destructive'>
          <AlertDescription>{t('Failed to load models')}</AlertDescription>
          <Button variant='outline' onClick={() => void query.refetch()}>
            {t('Retry')}
          </Button>
        </Alert>
      )}
      {query.isSuccess && (
        <div className='space-y-2'>
          <Label htmlFor='codex-setup-model'>{t('Primary Model')}</Label>
          <Combobox
            id='codex-setup-model'
            aria-label={t('Primary Model')}
            options={models.map((value) => ({ value, label: value }))}
            value={model}
            onValueChange={(value) => setSelectedModel(value ?? '')}
            allowCustomValue={false}
          />
        </div>
      )}
      {invalidConfig && (
        <Alert variant='destructive'>
          <AlertDescription>
            {t(
              'Cannot generate the script. Check the API key, model and HTTPS server address.'
            )}
          </AlertDescription>
        </Alert>
      )}
      {script && (
        <>
          <p className='text-muted-foreground text-sm'>
            {t('Run the downloaded file from its folder:')}
          </p>
          <code className='bg-muted block overflow-x-auto rounded-md p-3 text-xs'>
            {platform === 'unix'
              ? `bash ./${filename}`
              : `powershell -NoProfile -ExecutionPolicy Bypass -File .\\${filename}`}
          </code>
          <CodeBlock
            code={script}
            filename={filename}
            title={filename}
            language={platform === 'unix' ? 'bash' : 'powershell'}
            showToolbar
            maxExpandedLines={14}
            enableCollapse={false}
          >
            <CopyButton
              value={script}
              aria-label={t('Copy script')}
              size='sm'
              variant='ghost'
            >
              {t('Copy script')}
            </CopyButton>
          </CodeBlock>
        </>
      )}
    </Dialog>
  )
}
