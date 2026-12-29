import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import * as z from 'zod'

import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'

import { SettingsForm } from '../components/settings-form-layout'
import { SettingsPageFormActions } from '../components/settings-page-context'
import { SettingsSection } from '../components/settings-section'
import { useResetForm } from '../hooks/use-reset-form'
import { useUpdateOption } from '../hooks/use-update-option'
import { removeTrailingSlash } from './utils'

const createProvenanceSchema = (t: (key: string) => string) =>
  z.object({
    group: z.string().trim(),
    base_url: z
      .string()
      .trim()
      .refine(
        (value) =>
          !value || /^https?:\/\/.+\/provenance-access\/\d+\/*$/.test(value),
        t('The address must end with /provenance-access/ and the group ID.')
      ),
    api_key: z.string().trim(),
  })

type ProvenanceFormValues = z.infer<ReturnType<typeof createProvenanceSchema>>

export function ProvenanceSettingsSection(props: {
  defaultValues: Omit<ProvenanceFormValues, 'api_key'>
}) {
  const { t } = useTranslation()
  const updateOption = useUpdateOption()
  // The server never returns the stored key.
  const defaultValues = { ...props.defaultValues, api_key: '' }
  const form = useForm<ProvenanceFormValues>({
    resolver: zodResolver(createProvenanceSchema(t)),
    defaultValues,
  })
  useResetForm(form, defaultValues)

  const onSubmit = async (values: ProvenanceFormValues) => {
    const next = { ...values, base_url: removeTrailingSlash(values.base_url) }
    for (const key of ['group', 'base_url', 'api_key'] as const) {
      if (next[key] === defaultValues[key]) continue
      await updateOption.mutateAsync({
        key: `provenance_setting.${key}`,
        value: next[key],
      })
    }
    form.setValue('api_key', '')
  }

  return (
    <SettingsSection title={t('Group provenance')}>
      <Form {...form}>
        <SettingsForm onSubmit={form.handleSubmit(onSubmit)} autoComplete='off'>
          <SettingsPageFormActions
            onSave={form.handleSubmit(onSubmit)}
            isSaving={updateOption.isPending}
          />
          <p className='text-muted-foreground text-xs'>
            {t(
              'Shows users of one group the upstream accounts behind it, from the performance monitor. Clear the group or the address to turn it off.'
            )}
          </p>
          <FormField
            control={form.control}
            name='group'
            render={({ field }) => (
              <FormItem className='self-start'>
                <FormLabel>{t('Group')}</FormLabel>
                <FormControl>
                  <Input
                    placeholder='Claude-Pro'
                    autoComplete='off'
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name='base_url'
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('Provenance API address')}</FormLabel>
                <FormControl>
                  <Input
                    type='url'
                    inputMode='url'
                    placeholder='https://example.com/api/v1/provenance-access/45'
                    autoComplete='off'
                    {...field}
                  />
                </FormControl>
                <FormDescription>
                  {t('Include the upstream group ID and leave out /accounts.')}
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name='api_key'
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('API key')}</FormLabel>
                <FormControl>
                  <Input
                    type='password'
                    placeholder={t('Enter new key to update')}
                    autoComplete='new-password'
                    {...field}
                  />
                </FormControl>
                <FormDescription>
                  {t('Leave blank to keep the existing key')}
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
        </SettingsForm>
      </Form>
    </SettingsSection>
  )
}
