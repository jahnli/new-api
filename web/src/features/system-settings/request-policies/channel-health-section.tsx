import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useMemo, useRef } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import * as z from 'zod'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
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
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { parseHttpStatusCodeRules } from '@/lib/http-status-code-rules'

import {
  SettingsControlChildren,
  SettingsControlGroup,
  SettingsForm,
  SettingsFormGrid,
  SettingsSwitchContent,
  SettingsSwitchItem,
} from '../components/settings-form-layout'
import { SettingsPageFormActions } from '../components/settings-page-context'
import { SettingsSection } from '../components/settings-section'
import { useResetForm } from '../hooks/use-reset-form'
import { useSystemOptions } from '../hooks/use-system-options'
import { isValidFeishuRobotWebhookUrl } from '../models/feishu-webhook-url'
import { safeNumberFieldProps } from '../utils/numeric-field'
import type { HealthSettings } from './defaults'
import { useSavePolicy } from './use-save-policy'

const numericString = z.string().refine((value) => {
  const trimmed = value.trim()
  if (!trimmed) return true
  return !Number.isNaN(Number(trimmed)) && Number(trimmed) >= 0
}, 'Enter a non-negative number or leave empty')

const channelTestModes = [
  'scheduled_all',
  'auto_ban_only',
  'passive_recovery',
] as const
type ChannelTestMode = (typeof channelTestModes)[number]
const MAX_CHANNEL_TEST_CONCURRENCY = 32

const createChannelHealthSchema = (
  t: (key: string, options?: Record<string, unknown>) => string,
  locale?: string
) =>
  z
    .object({
      ChannelDisableThreshold: numericString,
      AutomaticDisableChannelEnabled: z.boolean(),
      AutomaticEnableChannelEnabled: z.boolean(),
      AutomaticDisableKeywords: z.string(),
      AutomaticDisableStatusCodes: z.string(),
      monitor_setting: z.object({
        auto_test_channel_enabled: z.boolean(),
        auto_test_channel_minutes: z.coerce
          .number()
          .int()
          .min(1, t('Interval must be at least 1 minute')),
        channel_recovery_minutes: z.coerce
          .number()
          .int(t('Enter a non-negative integer'))
          .min(0, t('Enter a non-negative integer'))
          .max(
            2147483647,
            t('Enter a number no greater than {{max}}', {
              max: formatNumber(2147483647, locale),
            })
          ),
        channel_test_concurrency: z.coerce
          .number()
          .int(t('Enter a positive integer'))
          .min(1, t('Channel test concurrency must be between 1 and 32'))
          .max(
            MAX_CHANNEL_TEST_CONCURRENCY,
            t('Channel test concurrency must be between 1 and 32')
          ),
        channel_test_mode: z.enum(channelTestModes),
        feishu_channel_status_webhook_url: z.string(),
        usage_log_error_alert_enabled: z.boolean(),
        usage_log_error_window_minutes: z.coerce
          .number()
          .int(t('Enter a positive integer'))
          .min(1, t('Error counting window must be between 1 and 1440 minutes'))
          .max(
            1440,
            t('Error counting window must be between 1 and 1440 minutes')
          ),
        usage_log_error_threshold: z.coerce
          .number()
          .int(t('Enter a positive integer'))
          .min(1, t('Error count threshold must be between 1 and 1000000'))
          .max(
            1000000,
            t('Error count threshold must be between 1 and 1000000')
          ),
      }),
    })
    .superRefine((values, ctx) => {
      if (
        values.monitor_setting.usage_log_error_alert_enabled &&
        !values.monitor_setting.feishu_channel_status_webhook_url.trim()
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['monitor_setting', 'feishu_channel_status_webhook_url'],
          message: t(
            'Configure the Feishu webhook before enabling usage log error alerts'
          ),
        })
      }
      const disableParsed = parseHttpStatusCodeRules(
        values.AutomaticDisableStatusCodes
      )
      if (!disableParsed.ok) {
        ctx.addIssue({
          code: 'custom',
          path: ['AutomaticDisableStatusCodes'],
          message: t('Invalid status code rules: {{tokens}}', {
            tokens: disableParsed.invalidTokens.join(', '),
          }),
        })
      }
      if (
        !isValidFeishuRobotWebhookUrl(
          values.monitor_setting.feishu_channel_status_webhook_url
        )
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['monitor_setting', 'feishu_channel_status_webhook_url'],
          message: t(
            'Enter a valid official Feishu robot webhook URL or leave empty'
          ),
        })
      }
    })

type ChannelHealthSchema = ReturnType<typeof createChannelHealthSchema>
type ChannelHealthFormValues = z.output<ChannelHealthSchema>
type ChannelHealthFormInput = z.input<ChannelHealthSchema>

type ChannelHealthSectionProps = {
  defaultValues: HealthSettings
}

function normalizeLineEndings(value: string) {
  return value.replaceAll('\r\n', '\n')
}

type NormalizedChannelHealthValues = {
  'monitor_setting.channel_recovery_minutes': number
  ChannelDisableThreshold: string
  AutomaticDisableChannelEnabled: boolean
  AutomaticEnableChannelEnabled: boolean
  AutomaticDisableKeywords: string
  AutomaticDisableStatusCodes: string
  'monitor_setting.auto_test_channel_enabled': boolean
  'monitor_setting.auto_test_channel_minutes': number
  'monitor_setting.channel_test_concurrency': number
  'monitor_setting.channel_test_mode': ChannelTestMode
  'monitor_setting.feishu_channel_status_webhook_url': string
  'monitor_setting.usage_log_error_alert_enabled': boolean
  'monitor_setting.usage_log_error_window_minutes': number
  'monitor_setting.usage_log_error_threshold': number
}

function normalizeChannelTestMode(value?: string): ChannelTestMode {
  if (value === 'auto_ban_only' || value === 'passive_recovery') {
    return value
  }
  return 'scheduled_all'
}

const buildFormDefaults = (
  defaults: ChannelHealthSectionProps['defaultValues']
): ChannelHealthFormInput => ({
  ChannelDisableThreshold: defaults.ChannelDisableThreshold ?? '',
  AutomaticDisableChannelEnabled: defaults.AutomaticDisableChannelEnabled,
  AutomaticEnableChannelEnabled: defaults.AutomaticEnableChannelEnabled,
  AutomaticDisableKeywords: normalizeLineEndings(
    defaults.AutomaticDisableKeywords ?? ''
  ),
  AutomaticDisableStatusCodes: defaults.AutomaticDisableStatusCodes ?? '',
  monitor_setting: {
    usage_log_error_alert_enabled:
      defaults['monitor_setting.usage_log_error_alert_enabled'] ?? false,
    usage_log_error_window_minutes:
      defaults['monitor_setting.usage_log_error_window_minutes'] ?? 5,
    usage_log_error_threshold:
      defaults['monitor_setting.usage_log_error_threshold'] ?? 10,
    auto_test_channel_enabled:
      defaults['monitor_setting.auto_test_channel_enabled'],
    auto_test_channel_minutes:
      defaults['monitor_setting.auto_test_channel_minutes'],
    channel_recovery_minutes:
      defaults['monitor_setting.channel_recovery_minutes'],
    channel_test_concurrency:
      defaults['monitor_setting.channel_test_concurrency'],
    channel_test_mode: normalizeChannelTestMode(
      defaults['monitor_setting.channel_test_mode']
    ),
    feishu_channel_status_webhook_url:
      defaults['monitor_setting.feishu_channel_status_webhook_url'] ?? '',
  },
})

const normalizeDefaults = (
  defaults: ChannelHealthSectionProps['defaultValues']
): NormalizedChannelHealthValues => ({
  'monitor_setting.usage_log_error_alert_enabled':
    defaults['monitor_setting.usage_log_error_alert_enabled'] ?? false,
  'monitor_setting.usage_log_error_window_minutes':
    defaults['monitor_setting.usage_log_error_window_minutes'] ?? 5,
  'monitor_setting.usage_log_error_threshold':
    defaults['monitor_setting.usage_log_error_threshold'] ?? 10,
  ChannelDisableThreshold: (defaults.ChannelDisableThreshold ?? '').trim(),
  AutomaticDisableChannelEnabled: defaults.AutomaticDisableChannelEnabled,
  AutomaticEnableChannelEnabled: defaults.AutomaticEnableChannelEnabled,
  AutomaticDisableKeywords: normalizeLineEndings(
    defaults.AutomaticDisableKeywords ?? ''
  ),
  AutomaticDisableStatusCodes: parseHttpStatusCodeRules(
    defaults.AutomaticDisableStatusCodes ?? ''
  ).normalized,
  'monitor_setting.auto_test_channel_enabled':
    defaults['monitor_setting.auto_test_channel_enabled'],
  'monitor_setting.auto_test_channel_minutes':
    defaults['monitor_setting.auto_test_channel_minutes'],
  'monitor_setting.channel_recovery_minutes':
    defaults['monitor_setting.channel_recovery_minutes'],
  'monitor_setting.channel_test_concurrency':
    defaults['monitor_setting.channel_test_concurrency'],
  'monitor_setting.channel_test_mode': normalizeChannelTestMode(
    defaults['monitor_setting.channel_test_mode']
  ),
  'monitor_setting.feishu_channel_status_webhook_url': (
    defaults['monitor_setting.feishu_channel_status_webhook_url'] ?? ''
  ).trim(),
})

const normalizeFormValues = (
  values: ChannelHealthFormValues
): NormalizedChannelHealthValues => ({
  'monitor_setting.usage_log_error_alert_enabled':
    values.monitor_setting.usage_log_error_alert_enabled,
  'monitor_setting.usage_log_error_window_minutes':
    values.monitor_setting.usage_log_error_window_minutes,
  'monitor_setting.usage_log_error_threshold':
    values.monitor_setting.usage_log_error_threshold,
  ChannelDisableThreshold: values.ChannelDisableThreshold.trim(),
  AutomaticDisableChannelEnabled: values.AutomaticDisableChannelEnabled,
  AutomaticEnableChannelEnabled: values.AutomaticEnableChannelEnabled,
  AutomaticDisableKeywords: normalizeLineEndings(
    values.AutomaticDisableKeywords
  ),
  AutomaticDisableStatusCodes: parseHttpStatusCodeRules(
    values.AutomaticDisableStatusCodes
  ).normalized,
  'monitor_setting.auto_test_channel_enabled':
    values.monitor_setting.auto_test_channel_enabled,
  'monitor_setting.auto_test_channel_minutes':
    values.monitor_setting.auto_test_channel_minutes,
  'monitor_setting.channel_recovery_minutes':
    values.monitor_setting.channel_recovery_minutes,
  'monitor_setting.channel_test_concurrency':
    values.monitor_setting.channel_test_concurrency,
  'monitor_setting.channel_test_mode': values.monitor_setting.channel_test_mode,
  'monitor_setting.feishu_channel_status_webhook_url':
    values.monitor_setting.feishu_channel_status_webhook_url.trim(),
})

export function ChannelHealthSection({
  defaultValues,
}: ChannelHealthSectionProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  // SettingsPage owns the query. The form edits stored values, never the
  // environment overrides returned alongside them.
  const monitor = useSystemOptions(false).data?.channel_monitor
  const overrides = [
    ...new Set([monitor?.interval_by, monitor?.enabled_by].filter(Boolean)),
  ]
  const updateOption = useSavePolicy()
  const channelHealthSchema = useMemo(
    () => createChannelHealthSchema(t, locale),
    [t, locale]
  )
  const baselineRef = useRef<NormalizedChannelHealthValues>(
    normalizeDefaults(defaultValues)
  )

  const formDefaults = useMemo(
    () => buildFormDefaults(defaultValues),
    [defaultValues]
  )

  const form = useForm<
    ChannelHealthFormInput,
    unknown,
    ChannelHealthFormValues
  >({
    resolver: zodResolver(channelHealthSchema),
    defaultValues: formDefaults,
  })

  useResetForm(form, formDefaults)
  useEffect(() => {
    baselineRef.current = normalizeDefaults(defaultValues)
  }, [defaultValues])

  const scheduledEnabled = monitor?.enabled_by
    ? monitor.auto_test_channel_enabled
    : form.watch('monitor_setting.auto_test_channel_enabled')
  const modes = [
    { value: 'scheduled_all', label: t('Actively check all channels') },
    {
      value: 'auto_ban_only',
      label: t('Actively check auto-disable-enabled channels'),
    },
    {
      value: 'passive_recovery',
      label: t('Check channels awaiting recovery only'),
    },
  ]
  const autoDisableStatusCodes = form.watch('AutomaticDisableStatusCodes')
  const channelTestMode = form.watch('monitor_setting.channel_test_mode')
  const passiveWithOwnInterval =
    channelTestMode === 'passive_recovery' &&
    Number(form.watch('monitor_setting.channel_recovery_minutes')) > 0
  let channelTestModeDescription: string
  switch (channelTestMode) {
    case 'auto_ban_only':
      channelTestModeDescription = t(
        'Periodically checks only channels with auto-disable enabled, excluding manually disabled channels.'
      )
      break
    case 'passive_recovery':
      channelTestModeDescription = t(
        'Does not check healthy channels. It only rechecks auto-disabled channels and restores them after they recover.'
      )
      break
    default:
      channelTestModeDescription = t(
        'Periodically checks all channels except manually disabled ones to detect failures and recover channels automatically.'
      )
  }
  const autoDisableParsed = useMemo(
    () => parseHttpStatusCodeRules(autoDisableStatusCodes),
    [autoDisableStatusCodes]
  )

  const onSubmit = async (values: ChannelHealthFormValues) => {
    const normalized = normalizeFormValues(values)
    const updates = (
      Object.keys(normalized) as Array<keyof HealthSettings>
    ).filter((key) => normalized[key] !== baselineRef.current[key])

    if (updates.length === 0) {
      toast.info(t('No changes to save'))
      return
    }

    try {
      await updateOption.mutateAsync(
        Object.fromEntries(updates.map((key) => [key, String(normalized[key])]))
      )
      baselineRef.current = normalized
    } catch (error) {
      handleServerError(error)
    }
  }

  return (
    <SettingsSection title={t('Channel health')}>
      <div className='text-muted-foreground space-y-1 text-sm'>
        {monitor && (
          <div className='space-y-1 wrap-anywhere'>
            <p className='text-foreground font-medium'>
              {t('Effective on this node')} {monitor.node_name}
            </p>
            {monitor.auto_test_channel_enabled ? (
              <p>
                {
                  modes.find((mode) => mode.value === monitor.channel_test_mode)
                    ?.label
                }
                {monitor.channel_test_mode !== 'passive_recovery' && (
                  <>
                    {' '}
                    ·{' '}
                    {t('Active checks every {{minutes}} min', {
                      minutes: formatNumber(
                        monitor.auto_test_channel_minutes,
                        locale
                      ),
                    })}
                  </>
                )}
                {' · '}
                {t('Recovery checks every {{minutes}} min', {
                  minutes: formatNumber(
                    monitor.channel_recovery_minutes,
                    locale
                  ),
                })}
                {' · '}
                {t('Channel test concurrency')}{' '}
                {formatNumber(monitor.channel_test_concurrency, locale)}
              </p>
            ) : (
              <p>{t('Scheduled checks are off')}</p>
            )}
          </div>
        )}
        {monitor && overrides.length > 0 && (
          <Alert className='my-3 wrap-anywhere'>
            <AlertTitle>{t('Legacy environment overrides')}</AlertTitle>
            <AlertDescription>
              {t(
                'The form shows saved settings. Remove {{variables}} from each node after saving and restart the service.',
                { variables: overrides.join(', ') }
              )}
              {monitor.interval_by && (
                <div>
                  {monitor.interval_by} ={' '}
                  {formatNumber(monitor.auto_test_channel_minutes, locale)}
                </div>
              )}
              {monitor.enabled_by && (
                <div>
                  {t('Scheduled channel tests')} ·{' '}
                  {monitor.auto_test_channel_enabled
                    ? t('Enabled')
                    : t('Disabled')}{' '}
                  ({monitor.enabled_by})
                </div>
              )}
            </AlertDescription>
          </Alert>
        )}
        <p>
          {form.watch('AutomaticDisableChannelEnabled')
            ? t(
                'Channels must also enable Auto Ban before automatic disabling can take effect.'
              )
            : t(
                'With these settings, automatic disabling is off for all channels.'
              )}
        </p>
        {form.watch('AutomaticEnableChannelEnabled') && !scheduledEnabled && (
          <p>
            {t(
              'Scheduled recovery is off. Bulk channel tests can still re-enable automatically disabled channels.'
            )}
          </p>
        )}
      </div>
      <Form {...form}>
        {/* eslint-disable react-hooks/refs -- react-hook-form exposes stable submit handlers through the form object. */}
        <SettingsForm onSubmit={form.handleSubmit(onSubmit)}>
          <SettingsPageFormActions
            onSave={form.handleSubmit(onSubmit)}
            isSaving={form.formState.isSubmitting}
          />

          <div className='flex min-w-0 flex-col gap-4'>
            <div className='flex flex-col gap-1'>
              <h4 className='text-sm font-medium'>
                {t('Channel status notifications')}
              </h4>
            </div>
            <FormField
              control={form.control}
              name='monitor_setting.feishu_channel_status_webhook_url'
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('Feishu group robot webhook URL')}</FormLabel>
                  <FormControl>
                    <Input
                      type='url'
                      autoComplete='off'
                      placeholder='https://open.feishu.cn/open-apis/bot/v2/hook/...'
                      value={field.value}
                      onChange={(event) => field.onChange(event.target.value)}
                    />
                  </FormControl>
                  <FormDescription>
                    {t(
                      'Used for automatic channel status notifications and usage log error alerts. Disable error alerts before clearing this URL.'
                    )}
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          <Separator />

          <div className='flex min-w-0 flex-col gap-4'>
            <h4 className='text-sm font-medium'>
              {t('Usage log error alerts')}
            </h4>
            <SettingsFormGrid>
              <FormField
                control={form.control}
                name='monitor_setting.usage_log_error_alert_enabled'
                render={({ field }) => (
                  <SettingsSwitchItem>
                    <SettingsSwitchContent>
                      <FormLabel>
                        {t('Enable usage log error checks')}
                      </FormLabel>
                      <FormDescription>
                        {t(
                          'Checks error logs across all channels every 30 seconds. When the threshold is reached within the rolling window, sends a Feishu alert at most once per window. Channel status is unchanged.'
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
              <FormField
                control={form.control}
                name='monitor_setting.usage_log_error_window_minutes'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      {t('Error counting window (minutes)')}
                    </FormLabel>
                    <FormControl>
                      <Input
                        type='number'
                        min={1}
                        max={1440}
                        step={1}
                        {...safeNumberFieldProps(field)}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name='monitor_setting.usage_log_error_threshold'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Error count threshold')}</FormLabel>
                    <FormControl>
                      <Input
                        type='number'
                        min={1}
                        max={1000000}
                        step={1}
                        {...safeNumberFieldProps(field)}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </SettingsFormGrid>
          </div>

          <Separator />

          <div className='flex min-w-0 flex-col gap-4'>
            <h4 className='text-sm font-medium'>
              {t('Channel health checks')}
            </h4>
            <SettingsFormGrid>
              <SettingsControlGroup>
                <FormField
                  control={form.control}
                  name='monitor_setting.auto_test_channel_enabled'
                  render={({ field }) => (
                    <SettingsSwitchItem>
                      <SettingsSwitchContent>
                        <FormLabel>{t('Scheduled channel tests')}</FormLabel>
                        <FormDescription>
                          {t(
                            'Run background checks using the selected test mode'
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

                <SettingsControlChildren
                  role='group'
                  aria-label={t('Scheduled test options')}
                  className='grid grid-cols-1 gap-x-5 gap-y-4 lg:grid-cols-2'
                >
                  <FormField
                    control={form.control}
                    name='monitor_setting.channel_test_mode'
                    render={({ field }) => (
                      <FormItem className='min-w-0 grid-cols-1 lg:col-span-2'>
                        <FormLabel>{t('Channel test mode')}</FormLabel>
                        <Select
                          items={modes}
                          value={field.value}
                          onValueChange={field.onChange}
                        >
                          <FormControl>
                            <SelectTrigger className='min-h-8 w-full min-w-0 py-1 whitespace-normal data-[size=default]:h-auto *:data-[slot=select-value]:line-clamp-none'>
                              <SelectValue />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent alignItemWithTrigger={false}>
                            <SelectGroup>
                              {modes.map((mode) => (
                                <SelectItem
                                  key={mode.value}
                                  value={mode.value}
                                  className='*:data-[slot=select-item-text]:min-w-0 *:data-[slot=select-item-text]:whitespace-normal'
                                >
                                  {mode.label}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                        <FormDescription>
                          {channelTestModeDescription}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name='monitor_setting.auto_test_channel_minutes'
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('Test interval (minutes)')}</FormLabel>
                        <FormControl>
                          <Input
                            type='number'
                            min={1}
                            step={1}
                            disabled={passiveWithOwnInterval}
                            {...safeNumberFieldProps(field)}
                          />
                        </FormControl>
                        <FormDescription>
                          {t(
                            'Intervals start when a check begins. Overlapping checks wait for the current run to finish.'
                          )}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name='monitor_setting.channel_recovery_minutes'
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>
                          {t('Recovery interval (minutes)')}
                        </FormLabel>
                        <FormControl>
                          <Input
                            type='number'
                            min={0}
                            step={1}
                            {...safeNumberFieldProps(field)}
                          />
                        </FormControl>
                        <FormDescription>
                          {t(
                            'Recheck automatically disabled channels separately. Set to 0 to follow the effective test interval.'
                          )}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </SettingsControlChildren>
              </SettingsControlGroup>

              <FormField
                control={form.control}
                name='monitor_setting.channel_test_concurrency'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Channel test concurrency')}</FormLabel>
                    <FormControl>
                      <Input
                        type='number'
                        min={1}
                        max={MAX_CHANNEL_TEST_CONCURRENCY}
                        step={1}
                        {...safeNumberFieldProps(field)}
                      />
                    </FormControl>
                    <FormDescription>
                      {t(
                        'Maximum number of channels tested at the same time (1-32)'
                      )}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name='AutomaticEnableChannelEnabled'
                render={({ field }) => (
                  <SettingsSwitchItem>
                    <SettingsSwitchContent>
                      <FormLabel>{t('Re-enable on success')}</FormLabel>
                      <FormDescription>
                        {t(
                          'Successful scheduled or bulk checks can restore automatically disabled channels. Manually disabled channels stay disabled.'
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
            </SettingsFormGrid>
          </div>

          <Separator />

          <div className='flex min-w-0 flex-col gap-4'>
            <h4 className='text-sm font-medium'>{t('Auto-disable rules')}</h4>
            <SettingsFormGrid>
              <FormField
                control={form.control}
                name='AutomaticDisableChannelEnabled'
                render={({ field }) => (
                  <SettingsSwitchItem>
                    <SettingsSwitchContent>
                      <FormLabel>{t('Disable on failure')}</FormLabel>
                      <FormDescription>
                        {t(
                          'Apply disable rules to upstream request errors and scheduled or bulk health checks'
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

              <FormField
                control={form.control}
                name='ChannelDisableThreshold'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      {t('Health check timeout threshold (seconds)')}
                    </FormLabel>
                    <FormControl>
                      <Input
                        type='number'
                        min={0}
                        step={1}
                        value={field.value}
                        onChange={(event) => field.onChange(event.target.value)}
                      />
                    </FormControl>
                    <FormDescription>
                      {t(
                        'With auto-disable on, a slow check can disable eligible channels and prevent recovery even if the request succeeds.'
                      )}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name='AutomaticDisableStatusCodes'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Auto-disable status codes')}</FormLabel>
                    <FormControl>
                      <Input
                        placeholder={t('e.g. 401, 403, 429, 500-599')}
                        value={field.value}
                        onChange={(event) => field.onChange(event.target.value)}
                      />
                    </FormControl>
                    <FormDescription>
                      {t(
                        'Accepts comma-separated status codes and inclusive ranges.'
                      )}{' '}
                      {autoDisableParsed.ok &&
                        autoDisableParsed.normalized &&
                        autoDisableParsed.normalized !== field.value.trim() && (
                          <span className='text-muted-foreground'>
                            {t('Normalized:')} {autoDisableParsed.normalized}
                          </span>
                        )}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name='AutomaticDisableKeywords'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Failure keywords')}</FormLabel>
                    <FormControl>
                      <Textarea
                        rows={6}
                        placeholder={t('one keyword per line')}
                        {...field}
                        onChange={(event) => field.onChange(event.target.value)}
                      />
                    </FormControl>
                    <FormDescription>
                      {t(
                        'If an upstream error contains any of these keywords (case insensitive), the channel will be disabled automatically.'
                      )}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </SettingsFormGrid>
          </div>
        </SettingsForm>
      </Form>
    </SettingsSection>
  )
}
