import { zodResolver } from '@hookform/resolvers/zod'
import {
  File01Icon,
  FileSearchIcon,
  Image01Icon,
  SecurityCheckIcon,
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useEffect } from 'react'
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
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/components/ui/input-group'
import { Switch } from '@/components/ui/switch'

import {
  SettingsControlGroup,
  SettingsForm,
  SettingsSwitchContent,
  SettingsSwitchField,
  SettingsSwitchItem,
} from '../components/settings-form-layout'
import { SettingsPageFormActions } from '../components/settings-page-context'
import { SettingsSection } from '../components/settings-section'
import { useUpdateOption } from '../hooks/use-update-option'

const createAuditSchema = (t: (key: string) => string) =>
  z
    .object({
      offHours: z.object({
        enabled: z.boolean(),
        start_hour: z.number().int().min(0).max(23),
        end_hour: z.number().int().min(0).max(23),
      }),
      imageStudioEnabled: z.boolean(),
      imageStudioDisplayHistoryLimit: z.number().int().min(1).max(1000),
      imageStudioStorageHistoryLimit: z.number().int().min(1).max(1000),
      requestContentEnabled: z.boolean(),
      showModelMappingDetails: z.boolean(),
    })
    .refine(
      (values) => values.offHours.end_hour >= values.offHours.start_hour,
      {
        path: ['offHours', 'end_hour'],
        message: t('End time cannot be earlier than start time'),
      }
    )

type AuditFormValues = z.infer<ReturnType<typeof createAuditSchema>>

type AuditSectionProps = {
  defaultValues: Omit<AuditFormValues, 'showModelMappingDetails'> & {
    showModelMappingDetails?: boolean
  }
}

const parseAuditHour = (rawValue: string): number => {
  const parsedHour = Number.parseInt(rawValue, 10)
  if (Number.isNaN(parsedHour)) return 0
  return Math.min(23, Math.max(0, parsedHour))
}

const parseImageStudioLimit = (rawValue: string): number => {
  const parsed = Number.parseInt(rawValue, 10)
  if (Number.isNaN(parsed)) return 1
  return Math.min(1000, Math.max(1, parsed))
}

const buildFormDefaults = (
  defaults: AuditSectionProps['defaultValues']
): AuditFormValues => ({
  offHours: { ...defaults.offHours },
  imageStudioEnabled: defaults.imageStudioEnabled,
  imageStudioDisplayHistoryLimit: defaults.imageStudioDisplayHistoryLimit || 10,
  imageStudioStorageHistoryLimit: defaults.imageStudioStorageHistoryLimit || 10,
  requestContentEnabled: defaults.requestContentEnabled,
  showModelMappingDetails: defaults.showModelMappingDetails ?? true,
})

export function AuditSection({ defaultValues }: AuditSectionProps) {
  const { t } = useTranslation()
  const updateOption = useUpdateOption()
  const auditSchema = createAuditSchema(t)
  const form = useForm<AuditFormValues>({
    resolver: zodResolver(auditSchema),
    mode: 'onChange',
    defaultValues: buildFormDefaults(defaultValues),
  })

  useEffect(() => {
    form.reset(buildFormDefaults(defaultValues))
  }, [defaultValues, form])

  const onSubmit = async (values: AuditFormValues) => {
    await Promise.all([
      updateOption.mutateAsync({
        key: 'audit_setting.off_hours',
        value: JSON.stringify(values.offHours),
      }),
      updateOption.mutateAsync({
        key: 'audit_setting.image_studio',
        value: values.imageStudioEnabled,
      }),
      updateOption.mutateAsync({
        key: 'audit_setting.image_studio_display_history_limit',
        value: values.imageStudioDisplayHistoryLimit,
      }),
      updateOption.mutateAsync({
        key: 'audit_setting.image_studio_max_history',
        value: values.imageStudioStorageHistoryLimit,
      }),
      updateOption.mutateAsync({
        key: 'RecordRequestMessageEnabled',
        value: values.requestContentEnabled,
      }),
      updateOption.mutateAsync({
        key: 'audit_setting.show_model_mapping_details',
        value: values.showModelMappingDetails,
      }),
    ])
  }

  return (
    <SettingsSection title={t('Security Audit')}>
      <Form {...form}>
        <SettingsForm onSubmit={form.handleSubmit(onSubmit)}>
          <SettingsPageFormActions
            onSave={form.handleSubmit(onSubmit)}
            isSaving={updateOption.isPending}
            saveLabel='Save audit settings'
          />
          <div className='space-y-6'>
            <section
              aria-labelledby='request-content-retention-title'
              className='space-y-3'
            >
              <h3
                id='request-content-retention-title'
                className='flex items-center gap-2 text-base font-semibold'
              >
                <span className='bg-primary/10 text-primary flex size-8 items-center justify-center rounded-lg'>
                  <HugeiconsIcon
                    icon={File01Icon}
                    className='size-4'
                    strokeWidth={2}
                    aria-hidden='true'
                  />
                </span>
                <span>{t('Request content retention')}</span>
              </h3>
              <SettingsControlGroup className='bg-card space-y-0 p-0'>
                <FormField
                  control={form.control}
                  name='requestContentEnabled'
                  render={({ field }) => (
                    <SettingsSwitchItem
                      data-audit-setting-card='request-content'
                      className='px-5 py-5'
                    >
                      <SettingsSwitchContent className='space-y-2'>
                        <FormLabel className='text-sm font-medium'>
                          {t('Record request content')}
                        </FormLabel>
                        <FormDescription className='text-sm leading-relaxed'>
                          {t(
                            'Store the user prompts and model parameters of each relay request for auditing. Keeping this on increases database writes and storage usage.'
                          )}
                        </FormDescription>
                      </SettingsSwitchContent>
                      <FormControl>
                        <Switch
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                    </SettingsSwitchItem>
                  )}
                />
              </SettingsControlGroup>
            </section>

            <section aria-labelledby='usage-logs-title' className='space-y-3'>
              <h3
                id='usage-logs-title'
                className='flex items-center gap-2 text-base font-semibold'
              >
                <span className='bg-primary/10 text-primary flex size-8 items-center justify-center rounded-lg'>
                  <HugeiconsIcon
                    icon={FileSearchIcon}
                    className='size-4'
                    strokeWidth={2}
                    aria-hidden='true'
                  />
                </span>
                <span>{t('Usage Logs')}</span>
              </h3>
              <SettingsControlGroup className='bg-card space-y-0 p-0'>
                <FormField
                  control={form.control}
                  name='showModelMappingDetails'
                  render={({ field }) => (
                    <SettingsSwitchField
                      controlId='show-model-mapping-details'
                      className='px-5 py-5'
                      label={t('Show model mapping details')}
                      description={
                        <>
                          {t(
                            'Show the requested model, upstream model, and response model in the Model column of usage logs.'
                          )}{' '}
                          {t('Super admins can always see these details.')}
                        </>
                      }
                      checked={field.value}
                      onCheckedChange={field.onChange}
                    />
                  )}
                />
              </SettingsControlGroup>
            </section>

            <section
              aria-labelledby='unusual-hours-audit-title'
              className='space-y-3'
            >
              <h3
                id='unusual-hours-audit-title'
                className='flex items-center gap-2 text-base font-semibold'
              >
                <span className='bg-primary/10 text-primary flex size-8 items-center justify-center rounded-lg'>
                  <HugeiconsIcon
                    icon={SecurityCheckIcon}
                    className='size-4'
                    strokeWidth={2}
                    aria-hidden='true'
                  />
                </span>
                <span>{t('Unusual-hours auditing')}</span>
              </h3>
              <SettingsControlGroup className='bg-card space-y-0 p-0'>
                <section
                  aria-labelledby='off-hours-audit-title'
                  data-audit-setting-card='off-hours'
                  className='overflow-hidden'
                >
                  <div className='flex items-center justify-between gap-6 p-5'>
                    <div className='min-w-0 space-y-1'>
                      <h4
                        id='off-hours-audit-title'
                        className='text-sm font-medium'
                      >
                        {t('Off-hours audit')}
                      </h4>
                      <p className='text-muted-foreground text-sm'>
                        {t(
                          'Enable auditing only during the configured time range'
                        )}
                      </p>
                    </div>
                    <FormField
                      control={form.control}
                      name='offHours.enabled'
                      render={({ field }) => (
                        <FormItem className='shrink-0 space-y-0'>
                          <FormLabel className='sr-only'>
                            {t('Off-hours audit')}
                          </FormLabel>
                          <FormControl>
                            <Switch
                              checked={field.value}
                              onCheckedChange={field.onChange}
                            />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                  </div>

                  <div
                    data-audit-time-range
                    className='grid gap-4 px-5 pb-5 sm:max-w-lg sm:grid-cols-2'
                  >
                    <FormField
                      control={form.control}
                      name='offHours.start_hour'
                      render={({ field }) => (
                        <FormItem className='space-y-2'>
                          <FormLabel>{t('Start time')}</FormLabel>
                          <FormControl>
                            <InputGroup className='bg-background'>
                              <InputGroupInput
                                type='number'
                                min={0}
                                max={23}
                                step={1}
                                value={field.value}
                                onBlur={field.onBlur}
                                onChange={(event) =>
                                  field.onChange(
                                    parseAuditHour(event.target.value)
                                  )
                                }
                              />
                              <InputGroupAddon align='inline-end'>
                                :00
                              </InputGroupAddon>
                            </InputGroup>
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name='offHours.end_hour'
                      render={({ field }) => (
                        <FormItem className='space-y-2'>
                          <FormLabel>{t('End time')}</FormLabel>
                          <FormControl>
                            <InputGroup className='bg-background'>
                              <InputGroupInput
                                type='number'
                                min={0}
                                max={23}
                                step={1}
                                value={field.value}
                                onBlur={field.onBlur}
                                onChange={(event) =>
                                  field.onChange(
                                    parseAuditHour(event.target.value)
                                  )
                                }
                              />
                              <InputGroupAddon align='inline-end'>
                                :00
                              </InputGroupAddon>
                            </InputGroup>
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                </section>
              </SettingsControlGroup>
            </section>

            <section
              aria-labelledby='image-history-title'
              className='space-y-3'
            >
              <h3
                id='image-history-title'
                className='flex items-center gap-2 text-base font-semibold'
              >
                <span className='bg-primary/10 text-primary flex size-8 items-center justify-center rounded-lg'>
                  <HugeiconsIcon
                    icon={Image01Icon}
                    className='size-4'
                    strokeWidth={2}
                    aria-hidden='true'
                  />
                </span>
                <span>{t('Image auditing and history')}</span>
              </h3>
              <SettingsControlGroup className='bg-card space-y-0 p-0'>
                <FormField
                  control={form.control}
                  name='imageStudioEnabled'
                  render={({ field }) => (
                    <SettingsSwitchItem
                      data-audit-setting-card='image-audit'
                      className='px-5 py-5'
                    >
                      <SettingsSwitchContent className='space-y-2'>
                        <FormLabel className='text-sm font-medium'>
                          {t('Enable image auditing')}
                        </FormLabel>
                        <FormDescription className='text-sm leading-relaxed'>
                          {t(
                            'Save Image Studio and API images and generation history'
                          )}
                        </FormDescription>
                      </SettingsSwitchContent>
                      <FormControl>
                        <Switch
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                    </SettingsSwitchItem>
                  )}
                />

                <div className='bg-muted/20 grid gap-6 rounded-b-xl border-t p-5 lg:grid-cols-2'>
                  <FormField
                    control={form.control}
                    name='imageStudioDisplayHistoryLimit'
                    render={({ field }) => (
                      <FormItem
                        data-audit-setting-card='image-studio-display-history-limit'
                        className='flex flex-col gap-3 space-y-0'
                      >
                        <SettingsSwitchContent className='space-y-2'>
                          <FormLabel className='text-sm font-medium'>
                            {t('Image studio display limit')}
                          </FormLabel>
                          <FormDescription className='text-sm leading-relaxed'>
                            {t(
                              'Maximum history entries; removing entries does not delete stored records or images'
                            )}
                          </FormDescription>
                        </SettingsSwitchContent>
                        <div className='mt-auto flex items-center justify-between gap-4'>
                          <span className='text-muted-foreground text-xs font-medium tracking-wide uppercase'>
                            {t('Displayed records')}
                          </span>
                          <FormControl>
                            <InputGroup className='bg-background w-32'>
                              <InputGroupInput
                                type='number'
                                min={1}
                                max={1000}
                                step={1}
                                value={field.value}
                                onBlur={field.onBlur}
                                onChange={(event) =>
                                  field.onChange(
                                    parseImageStudioLimit(event.target.value)
                                  )
                                }
                              />
                            </InputGroup>
                          </FormControl>
                        </div>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name='imageStudioStorageHistoryLimit'
                    render={({ field }) => (
                      <FormItem
                        data-audit-setting-card='image-studio-storage-history-limit'
                        className='flex flex-col gap-3 space-y-0'
                      >
                        <SettingsSwitchContent className='space-y-2'>
                          <FormLabel className='text-sm font-medium'>
                            {t('Image studio storage limit')}
                          </FormLabel>
                          <FormDescription className='text-sm leading-relaxed'>
                            {t(
                              'Generation history storage limit; exceeding it deletes older records and images'
                            )}
                          </FormDescription>
                        </SettingsSwitchContent>
                        <div className='mt-auto flex items-center justify-between gap-4'>
                          <span className='text-muted-foreground text-xs font-medium tracking-wide uppercase'>
                            {t('Stored records')}
                          </span>
                          <FormControl>
                            <InputGroup className='bg-background w-32'>
                              <InputGroupInput
                                type='number'
                                min={1}
                                max={1000}
                                step={1}
                                value={field.value}
                                onBlur={field.onBlur}
                                onChange={(event) =>
                                  field.onChange(
                                    parseImageStudioLimit(event.target.value)
                                  )
                                }
                              />
                            </InputGroup>
                          </FormControl>
                        </div>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
              </SettingsControlGroup>
            </section>
          </div>
        </SettingsForm>
      </Form>
    </SettingsSection>
  )
}
