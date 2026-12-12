import { zodResolver } from '@hookform/resolvers/zod'
import { UserAvatarInline } from '@semi-intl/avatar/avatar'
import { useQuery } from '@tanstack/react-query'
import { FileDown } from 'lucide-react'
import { useForm, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'

import { DatePicker } from '@/components/date-picker'
import { Dialog } from '@/components/dialog'
import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
import { Button } from '@/components/ui/button'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { getUserUsageAnalysis } from '@/features/data-overview/api'
import { toIntlLocale } from '@/i18n/languages'
import { formatCurrencyAmount } from '@/lib/currency'
import dayjs from '@/lib/dayjs'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import {
  getServerErrorMessage,
  requireServerSuccess,
} from '@/lib/server-error-message'

import type { User } from '../types'

const SETTLEMENT_SUPPLIER = '上海繁竞科技有限公司'

interface UserSettlementDialogProps {
  user: User
  onOpenChange: (open: boolean) => void
}

export function UserSettlementDialog(props: UserSettlementDialogProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  // Calendar controls use local Dates; interpret their calendar dates in Beijing.
  const today = new Date(Date.now() + 8 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10)
  const previousMonth = dayjs(today).subtract(1, 'month')
  const schema = z
    .object({
      start: z.date({ error: t('Required') }),
      end: z.date({ error: t('Required') }),
    })
    .refine((value) => value.start <= value.end, {
      message: t('End date must be on or after start date'),
      path: ['end'],
    })
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: {
      start: previousMonth.startOf('month').toDate(),
      end: previousMonth.endOf('month').startOf('day').toDate(),
    },
  })
  const start = useWatch({ control: form.control, name: 'start' })
  const end = useWatch({ control: form.control, name: 'end' })
  const startDate = dayjs(start).format('YYYY-MM-DD')
  const endDate = dayjs(end).format('YYYY-MM-DD')
  const startTimestamp = Date.parse(`${startDate}T00:00:00+08:00`) / 1000
  const endTimestamp = Date.parse(`${endDate}T23:59:59+08:00`) / 1000
  const validRange =
    Number.isFinite(startTimestamp) &&
    Number.isFinite(endTimestamp) &&
    startTimestamp <= endTimestamp &&
    endDate <= today
  const customer = props.user.display_name?.trim() ?? ''
  const analysis = useQuery({
    queryKey: ['user-settlement', props.user.id, startTimestamp, endTimestamp],
    queryFn: async () => {
      const response = requireServerSuccess(
        await getUserUsageAnalysis({
          company_id: 0,
          department_id: '',
          user_id: props.user.id,
          start_timestamp: startTimestamp,
          end_timestamp: endTimestamp,
        })
      )
      const dailyStats = response.data.daily_stats
      // The API serializes an empty Go slice as null when there are no records.
      if (dailyStats === null) return null
      if (!Array.isArray(dailyStats)) {
        throw new Error(t('Invalid settlement statistics'))
      }
      if (dailyStats.length === 0) return null
      // Daily statistics cover every model, including those outside model rankings.
      let tokens = 0
      let quota = 0
      for (const day of dailyStats) {
        tokens += day.total_tokens
        quota += day.total_quota
      }
      const amount = quota * response.data.quota_to_cny
      if (
        !Number.isSafeInteger(tokens) ||
        !Number.isSafeInteger(quota) ||
        !Number.isFinite(amount) ||
        !(response.data.quota_to_cny > 0)
      ) {
        throw new Error(t('Invalid settlement statistics'))
      }
      return { tokens, amount }
    },
    enabled: validRange,
    meta: { errorToast: false },
  })
  const submitting = form.formState.isSubmitting
  const usage = analysis.data
    ? formatNumber(analysis.data.tokens / 100_000_000, locale, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })
    : '—'
  const amount = analysis.data
    ? formatCurrencyAmount(analysis.data.amount, 'CNY', locale)
    : '—'

  const exportStatement = form.handleSubmit(async () => {
    if (
      !validRange ||
      !customer ||
      !analysis.data ||
      analysis.isFetching ||
      analysis.isError
    ) {
      return
    }
    try {
      const { createSettlementDocx } = await import('../lib/settlement-docx')
      const title = t('Token usage and fee confirmation')
      const blob = await createSettlementDocx({
        title,
        supplier: `${t('Supplier')}: ${SETTLEMENT_SUPPLIER}`,
        customer: `${t('Customer')}: ${customer}`,
        issueDate: `${t('Issue date')}: ${today}`,
        periodTitle: t('Settlement period (Beijing time)'),
        period: `${startDate} 00:00:00 — ${endDate} 23:59:59`,
        headers: [
          t('Billing item'),
          t('Usage (100M tokens)'),
          t('Amount (CNY)'),
        ],
        values: ['Token', usage, amount],
        exactUsage: `${t('Total tokens')}: ${formatNumber(analysis.data.tokens, locale, { maximumFractionDigits: 0 })}`,
        confirmation: t(
          'The customer confirms the settlement period, Token usage and total fee above.'
        ),
        customerSignature: t('Customer representative'),
        signatureDate: `${t('Signature date')}: ____ / ____ / ____`,
      })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download =
        `${customer}_${title}_${startDate}_${endDate}.docx`.replaceAll(
          /[\p{Cc}<>:"/\\|?*]/gu,
          '_'
        )
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      // Keep the URL alive until the browser has started reading the download.
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
      props.onOpenChange(false)
    } catch (error) {
      handleServerError(error, t('Failed to export settlement statement'))
    }
  })

  return (
    <Dialog
      open
      onOpenChange={(open) => !submitting && props.onOpenChange(open)}
      title={t('Export settlement statement')}
      footer={
        <>
          <Button
            variant='outline'
            disabled={submitting}
            onClick={() => props.onOpenChange(false)}
          >
            {t('Cancel')}
          </Button>
          <Button
            onClick={exportStatement}
            disabled={
              submitting ||
              !validRange ||
              !customer ||
              !analysis.data ||
              analysis.isFetching ||
              analysis.isError
            }
          >
            <FileDown />
            {submitting ? t('Exporting...') : t('Export')}
          </Button>
        </>
      }
    >
      <Form {...form}>
        <form onSubmit={exportStatement} className='space-y-4'>
          <fieldset disabled={submitting} className='space-y-4'>
            <div className='text-sm'>
              <span className='text-muted-foreground'>{t('Supplier')}: </span>
              {SETTLEMENT_SUPPLIER}
            </div>
            <div className='text-sm'>
              <span className='text-muted-foreground'>{t('Customer')}: </span>
              {customer ? (
                <UserAvatarInline
                  size='small'
                  user={{ name: customer, avatarUrl: props.user.avatar_url }}
                />
              ) : (
                '—'
              )}
            </div>
            {!customer && (
              <p role='alert' className='text-destructive text-sm'>
                {t(
                  'Set a display name for this user before exporting a settlement statement.'
                )}
              </p>
            )}
            <div className='grid gap-4 sm:grid-cols-2'>
              <FormField
                control={form.control}
                name='start'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Start date')}</FormLabel>
                    <FormControl>
                      <DatePicker
                        selected={field.value}
                        onSelect={(date) => date && field.onChange(date)}
                        maxDate={dayjs(today).endOf('day').toDate()}
                        className='w-full'
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name='end'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('End date')}</FormLabel>
                    <FormControl>
                      <DatePicker
                        selected={field.value}
                        onSelect={(date) => date && field.onChange(date)}
                        minDate={start}
                        maxDate={dayjs(today).endOf('day').toDate()}
                        className='w-full'
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
          </fieldset>
          {!validRange && (
            <p role='alert' className='text-destructive text-sm'>
              {t('End date must be on or after start date')}
            </p>
          )}
          {validRange && analysis.isPending && (
            <LoadingState className='min-h-24' />
          )}
          {validRange && analysis.isError && (
            <ErrorState
              className='min-h-24'
              description={getServerErrorMessage(analysis.error)}
              onRetry={() => void analysis.refetch()}
            />
          )}
          {validRange && analysis.isSuccess && !analysis.data && (
            <EmptyState className='min-h-24' />
          )}
          {validRange && analysis.isSuccess && analysis.data && (
            <dl className='grid grid-cols-2 gap-4 rounded-lg border p-4 text-sm'>
              <div>
                <dt className='text-muted-foreground'>
                  {t('Usage (100M tokens)')}
                </dt>
                <dd className='mt-1 font-medium tabular-nums'>{usage}</dd>
              </div>
              <div>
                <dt className='text-muted-foreground'>{t('Amount (CNY)')}</dt>
                <dd className='mt-1 font-medium tabular-nums'>{amount}</dd>
              </div>
              <div className='text-muted-foreground col-span-2'>
                <dt className='inline'>{t('Total tokens')}: </dt>
                <dd className='inline'>
                  {formatNumber(analysis.data.tokens, locale, {
                    maximumFractionDigits: 0,
                  })}
                </dd>
              </div>
            </dl>
          )}
        </form>
      </Form>
    </Dialog>
  )
}
