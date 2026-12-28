import { useFormContext } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import {
  FormControl,
  FormField,
  FormItem,
  FormMessage,
} from '@/components/ui/form'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'

import { SettingsCard } from '../components/settings-card'
import type { RoutingPolicyFormValues } from './routing-form'

export function RoutingModeSection() {
  const { t } = useTranslation()
  const form = useFormContext<RoutingPolicyFormValues>()
  const modes = [
    {
      value: 'off',
      label: t('Off'),
      description: t('Channels of the same priority are picked by weight.'),
    },
    {
      value: 'observe',
      label: t('Observe'),
      description: t(
        'Still picks by weight. Logs show the channel performance routing would pick.'
      ),
    },
    {
      value: 'on',
      label: t('On'),
      description: t(
        'Picks by failure rate, speed and cache hit rate. Weights are ignored.'
      ),
    },
  ] as const
  return (
    <SettingsCard
      title={t('Performance routing')}
      description={t(
        'Decides between channels of the same priority. Priority and session affinity always come first.'
      )}
      className='shadow-none'
    >
      <FormField
        control={form.control}
        name='channel_routing_mode'
        render={({ field }) => (
          <FormItem>
            <FormControl>
              <RadioGroup
                aria-label={t('Performance routing')}
                value={field.value}
                onValueChange={field.onChange}
                className='gap-2 sm:grid-cols-3'
              >
                {modes.map((mode) => (
                  <Label
                    key={mode.value}
                    htmlFor={`routing-mode-${mode.value}`}
                    className='hover:bg-muted/30 flex h-full cursor-pointer items-start gap-3 rounded-lg border px-4 py-3 font-normal'
                  >
                    <RadioGroupItem
                      id={`routing-mode-${mode.value}`}
                      aria-labelledby={`routing-mode-${mode.value}-label`}
                      aria-describedby={`routing-mode-${mode.value}-description`}
                      value={mode.value}
                    />
                    <span className='flex min-w-0 flex-col gap-1'>
                      <span id={`routing-mode-${mode.value}-label`}>
                        {mode.label}
                      </span>
                      <span
                        id={`routing-mode-${mode.value}-description`}
                        className='text-muted-foreground text-xs'
                      >
                        {mode.description}
                      </span>
                    </span>
                  </Label>
                ))}
              </RadioGroup>
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
    </SettingsCard>
  )
}
