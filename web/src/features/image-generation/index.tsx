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
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ImagePlus,
  Loader2,
  RotateCcw,
  SlidersHorizontal,
  WandSparkles,
} from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { z } from 'zod'

import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Textarea } from '@/components/ui/textarea'
import { getServerErrorMessage } from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

import {
  generateImage,
  imageGenerationModelsOptions,
  type ImageParameters,
  type ImageSettings,
  supportedImageSettings,
} from './api'
import { imageHistoryQueryKey, saveImageHistory } from './history-store'
import { ImageHistory } from './image-history'
import { ImageParameterFields } from './image-parameters'
import { ImagePreview } from './image-preview'
import { ImageModelMenu } from './ImageModelMenu'
import { ImageReferences, type ImageReference } from './ImageReferences'

const maxPromptLength = 32000
const promptSchema = z.object({
  prompt: z.string().trim().min(1).max(maxPromptLength),
})

export function ImageGeneration() {
  const { t } = useTranslation()
  const userId = useAuthStore((state) => state.auth.user?.id)
  const models = useQuery(imageGenerationModelsOptions(userId))
  let content
  if (models.isPending) {
    content = <LoadingState />
  } else if (models.isError) {
    content = (
      <ErrorState
        title={t('Could not load image models')}
        description={getServerErrorMessage(models.error)}
        onRetry={() => void models.refetch()}
      />
    )
  } else if (models.data.models.length === 0) {
    content = <EmptyState icon={ImagePlus} title={t('No models available')} />
  } else {
    content = (
      <ImageGenerationForm
        key={userId}
        userId={userId}
        models={models.data.models}
        parameters={models.data.parameters}
      />
    )
  }
  return (
    <div className='mx-auto w-full max-w-7xl space-y-4 p-4 sm:p-5 lg:px-8'>
      <header className='flex flex-wrap items-center justify-between gap-3'>
        <div className='flex items-center gap-3'>
          <span className='bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-xl'>
            <WandSparkles className='size-5' aria-hidden='true' />
          </span>
          <h1 className='text-2xl font-semibold tracking-tight'>
            {t('Image Studio')}
          </h1>
        </div>
        {userId != null && <ImageHistory key={userId} userId={userId} />}
      </header>
      {content}
    </div>
  )
}

function ImageGenerationForm(props: {
  userId: number | undefined
  models: string[]
  parameters: Record<string, ImageParameters>
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const promptId = useId()
  const submitting = useRef(false)
  const [selectedModel, setSelectedModel] = useState('')
  const [selectedSettings, setSettings] = useState<ImageSettings>({})
  const [references, setReferences] = useState<ImageReference[]>([])
  const [image, setImage] = useState<string | null>(null)
  const model = props.models.includes(selectedModel)
    ? selectedModel
    : props.models[0]
  const parameters = props.parameters[model]
  const settings = supportedImageSettings(parameters, selectedSettings)
  const canEdit =
    !!parameters?.max_references && !!parameters.max_reference_bytes
  const editing = canEdit && references.length > 0
  const form = useForm({
    resolver: zodResolver(promptSchema),
    defaultValues: { prompt: '' },
  })
  const generation = useMutation({
    mutationFn: generateImage,
    retry: false,
    meta: { errorToast: false },
    onSuccess: (src, { references: _references, ...input }) => {
      if (!src) return
      setImage(src)
      const userId = props.userId
      if (userId == null) return
      void saveImageHistory(userId, input, src)
        .then(() =>
          queryClient.invalidateQueries({
            queryKey: imageHistoryQueryKey(userId),
          })
        )
        .catch(() => {
          if (useAuthStore.getState().auth.user?.id === userId) {
            toast.error(t('Could not save this image to local history'))
          }
        })
    },
    onSettled: () => {
      submitting.current = false
    },
  })
  let error: string | null = null
  if (generation.error) {
    error = getServerErrorMessage(
      generation.error,
      t('Could not generate an image')
    )
  } else if (generation.isSuccess && !generation.data) {
    error = t('The model returned no image')
  }

  const actionLabel = editing ? t('Edit image') : t('Generate image')
  return (
    <div className='grid min-w-0 gap-4 sm:gap-5'>
      <ImageModelMenu
        models={props.models}
        parameters={props.parameters}
        model={model}
        onModelChange={(name) => {
          setSelectedModel(name)
          setSettings(supportedImageSettings(props.parameters[name], settings))
          if (!props.parameters[name]?.max_references) setReferences([])
        }}
        disabled={generation.isPending}
      />
      <div className='grid min-w-0 gap-4 sm:gap-5 @3xl/content:grid-cols-[minmax(23rem,2fr)_minmax(0,3fr)]'>
        <form
          className='bg-card flex min-w-0 flex-col gap-3.5 rounded-2xl border p-4 sm:p-5'
          onSubmit={form.handleSubmit((values) => {
            if (submitting.current) return
            submitting.current = true
            generation.mutate({
              model,
              ...values,
              ...settings,
              references: editing ? references.map((item) => item.file) : [],
            })
          })}
        >
          <header className='flex min-h-7 items-center justify-between gap-2 border-b pb-3'>
            <h2 className='flex min-w-0 items-center gap-2 text-sm font-semibold'>
              <SlidersHorizontal
                className='text-muted-foreground size-4 shrink-0'
                aria-hidden='true'
              />
              <span className='[overflow-wrap:anywhere]'>{model}</span>
            </h2>
            {parameters && (
              <Button
                type='button'
                variant='ghost'
                size='sm'
                className='text-muted-foreground'
                disabled={
                  generation.isPending || Object.keys(settings).length === 0
                }
                onClick={() => setSettings({})}
              >
                <RotateCcw aria-hidden='true' />
                {t('Reset')}
              </Button>
            )}
          </header>
          <FieldGroup className='gap-3.5'>
            {canEdit && (
              <ImageReferences
                files={references}
                onChange={setReferences}
                maxFiles={parameters.max_references ?? 0}
                maxBytes={parameters.max_reference_bytes ?? 0}
                disabled={generation.isPending}
              />
            )}
            <Field>
              <FieldLabel htmlFor={promptId}>{t('Image prompt')}</FieldLabel>
              <Textarea
                {...form.register('prompt')}
                id={promptId}
                className='border-border bg-background/50 min-h-24 resize-y rounded-xl p-3 leading-relaxed'
                placeholder={
                  editing
                    ? t('Describe what to change and what to keep')
                    : t('Describe the image you want to generate')
                }
                maxLength={maxPromptLength}
                aria-invalid={!!form.formState.errors.prompt}
                aria-describedby={
                  form.formState.errors.prompt ? `${promptId}-error` : undefined
                }
              />
              {form.formState.errors.prompt && (
                <FieldError id={`${promptId}-error`}>
                  {t('Enter an image prompt')}
                </FieldError>
              )}
            </Field>
            {parameters && (
              <ImageParameterFields
                options={parameters}
                settings={settings}
                onChange={(next) =>
                  setSettings(supportedImageSettings(parameters, next))
                }
                disabled={generation.isPending}
              />
            )}
          </FieldGroup>
          <div className='mt-auto space-y-3 pt-1'>
            {error && (
              <Alert variant='destructive' role='alert'>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            <Button
              type='submit'
              className='h-11 w-full gap-2 rounded-xl'
              disabled={generation.isPending}
            >
              {generation.isPending ? (
                <Loader2
                  className='motion-safe:animate-spin'
                  aria-hidden='true'
                />
              ) : (
                <WandSparkles aria-hidden='true' />
              )}
              {generation.isPending ? t('Generating...') : actionLabel}
            </Button>
          </div>
        </form>

        <ImagePreview src={image} pending={generation.isPending} />
      </div>
    </div>
  )
}
