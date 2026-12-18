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
import type { ColumnDef } from '@tanstack/react-table'
import { CircleAlert, GitBranch, KeyRound, Sparkles } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { StatusBadge, type StatusBadgeProps } from '@/components/status-badge'
import { TextTooltip } from '@/components/text-tooltip'
import { TokenBreakdownTooltipContent } from '@/components/token-breakdown-tooltip-content'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { usePricingData } from '@/features/pricing/hooks/use-pricing-data'
import {
  formatTierLabel,
  normalizeTierLabel,
  parseTaskTiersFromExpr,
} from '@/features/pricing/lib/billing-expr'
import {
  formatTaskUsageUnitPrice,
  getTaskUsagePriceUnitLabelKey,
} from '@/features/pricing/lib/dynamic-price'
import { pluginUsageSchema } from '@/features/pricing/lib/plugin-pricing'
import { taskUsageUnitLabel } from '@/features/pricing/lib/task-price-display'
import type { BillingUsageSchema } from '@/features/pricing/types'
import { useDemoMode } from '@/hooks/use-demo-mode'
import { toIntlLocale } from '@/i18n/languages'
import { formatBillingCurrencyFromUSD } from '@/lib/currency'
import { DEMO_MODE_MASK, maskFormattedCurrencyAmount } from '@/lib/demo-mode'
import {
  formatLogQuota,
  formatNumber,
  formatTimestampToDate,
  formatUseTime,
} from '@/lib/format'
import { ROLE } from '@/lib/roles'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { LOG_TYPE_ALL_VALUE, LOG_TYPE_ENUM } from '../../constants'
import type { UsageLog } from '../../data/schema'
import { getUsageLogChannelDisplay } from '../../lib/channel-visibility'
import {
  formatModelName,
  getEffectiveLogGroupRatio,
  getFirstResponseTimeColor,
  getResponseTimeColor,
  decodeBillingExprB64,
  getTieredBillingSummary,
  hasAnyCacheTokens,
  isViolationFeeLog,
  logTokenName,
  parseLogOther,
  renderAuditContent,
  renderLogContent,
} from '../../lib/format'
import {
  getLogTypeConfig,
  isDisplayableLogType,
  isPerCallBilling,
  isTimingLogType,
} from '../../lib/utils'
import type { LogOtherData } from '../../types'
import { DetailsDialog } from '../dialogs/details-dialog'
import { RequestContentDialog } from '../dialogs/request-content-dialog'
import { LogCostDisplay } from '../log-cost-display'
import { LogIpAddress } from '../log-ip-address'
import { LogRequestTransportBadge } from '../log-request-transport-badge'
import { LogUserCell } from '../log-user-cell'
import { ModelBadge } from '../model-badge'
import {
  parseUserMessages,
  useRequestMessage,
} from '../request-messages-provider'
import { RequestPluginLogMarker } from '../request-plugin-record'
import { useUsageLogsContext } from '../usage-logs-provider'

interface DetailSegment {
  text: string
  muted?: boolean
  danger?: boolean
}

const SENSITIVE_COST_MASK = '•••'
const SENSITIVE_LOG_MASK = '••••'

function formatRatioCompact(ratio: number | undefined): string {
  if (ratio == null || !Number.isFinite(ratio)) return '-'
  return ratio % 1 === 0
    ? String(ratio)
    : ratio.toFixed(4).replace(/\.?0+$/, '')
}

function getGroupRatioText(
  other: LogOtherData | null,
  canViewGroupRatio: boolean
): string | null {
  if (!canViewGroupRatio) return null

  const userGroupRatio = other?.user_group_ratio
  if (
    userGroupRatio != null &&
    userGroupRatio !== -1 &&
    Number.isFinite(userGroupRatio)
  ) {
    return `${formatRatioCompact(userGroupRatio)}x`
  }

  const groupRatio = other?.group_ratio
  if (groupRatio != null && groupRatio !== 1 && Number.isFinite(groupRatio)) {
    return `${formatRatioCompact(groupRatio)}x`
  }

  return null
}

function buildDetailSegments(
  log: UsageLog,
  other: LogOtherData | null,
  t: (key: string, opts?: Record<string, unknown>) => string,
  isAdmin = false,
  canViewGroupRatio = isAdmin,
  demoMode = false,
  sensitiveVisible = true,
  language = 'en',
  usageSchema?: BillingUsageSchema
): DetailSegment[] {
  const segments = buildTypeDetailSegments(
    log,
    other,
    t,
    isAdmin,
    canViewGroupRatio,
    demoMode,
    sensitiveVisible,
    language,
    usageSchema
  )
  const adminSegments: DetailSegment[] = []
  // Quota saturation is a rare, admin-only anomaly marker; surface it first
  // and in danger styling so it stands out on the related billing log. The
  // backend already strips admin_info for non-admins; gate on isAdmin too as
  // defense in depth so the marker never leaks if that changes.
  if (isAdmin && other?.admin_info?.quota_saturation) {
    adminSegments.push({ text: t('Quota clamped'), danger: true })
  }
  return [...adminSegments, ...segments]
}

function buildTypeDetailSegments(
  log: UsageLog,
  other: LogOtherData | null,
  t: (key: string, opts?: Record<string, unknown>) => string,
  isAdmin: boolean,
  canViewGroupRatio = isAdmin,
  demoMode = false,
  sensitiveVisible = true,
  language = 'en',
  usageSchema?: BillingUsageSchema
): DetailSegment[] {
  // Top-up, audit, and login logs can carry a localized operation descriptor.
  if (log.type === 1 || log.type === 3 || log.type === 7) {
    const text = renderAuditContent(other, t) ?? renderLogContent(other, t)
    return text ? [{ text }] : []
  }

  if (log.type === 6) {
    return [{ text: t('Async task refund') }]
  }

  if (log.type !== 2) return []

  const maskVisibleAmount = (formattedAmount: string) => {
    if (demoMode) {
      return maskFormattedCurrencyAmount(formattedAmount, DEMO_MODE_MASK)
    }
    return sensitiveVisible
      ? formattedAmount
      : maskFormattedCurrencyAmount(formattedAmount, SENSITIVE_LOG_MASK)
  }
  const isViolation = isViolationFeeLog(other)
  if (isViolation) {
    const segments: DetailSegment[] = []
    const formattedFee = formatLogQuota(other?.fee_quota ?? log.quota)
    const visibleFee = maskVisibleAmount(formattedFee)
    segments.push({ text: t('Violation Fee'), danger: true })
    if (other?.violation_fee_code) {
      segments.push({
        text: other.violation_fee_code,
        muted: true,
      })
    }
    segments.push({
      text: `${t('Fee')}: ${visibleFee}`,
      muted: true,
    })
    return segments
  }

  if (!other) return []

  const segments: DetailSegment[] = []

  const priceOpts = { digitsLarge: 4, digitsSmall: 6, abbreviate: false }
  const formatVisiblePrice = (price: number) => {
    const formattedPrice = formatBillingCurrencyFromUSD(price, priceOpts)
    return maskVisibleAmount(formattedPrice)
  }
  const formatPrice = (price: number) => `${formatVisiblePrice(price)}/M`
  const formatPriceCompact = (price: number) => formatVisiblePrice(price)
  const formatPriceList = (prices: string[], showUnit: boolean) => {
    const text = prices.join(' / ')
    return showUnit ? `${text}/M` : text
  }
  const isTieredExpr = other.billing_mode === 'tiered_expr'
  const tieredSummary = getTieredBillingSummary(other, log.model_name)
  const groupPriceRatio = getEffectiveLogGroupRatio(other)
  if (isTieredExpr && other.is_task) {
    const tiers = parseTaskTiersFromExpr(
      decodeBillingExprB64(other.expr_b64),
      usageSchema,
      true
    )
    const tier = tiers.find(
      (entry) =>
        Boolean(other.matched_tier) &&
        normalizeTierLabel(entry.label) ===
          normalizeTierLabel(other.matched_tier)
    )
    if (tier) {
      const formatTaskPrice = (price: number) => {
        const formatted = formatTaskUsageUnitPrice(price * groupPriceRatio, {
          tokenUnit: 'M',
        })
        return maskVisibleAmount(formatted)
      }
      const prices = Object.entries(tier.unitPrices).map(([field, price]) => {
        const definition = usageSchema?.[field]
        const unitKey = getTaskUsagePriceUnitLabelKey(definition?.unit)
        const unitLabel = taskUsageUnitLabel(definition, language, t(unitKey))
        return `${field} ${formatTaskPrice(price)}/${unitLabel}`
      })
      if (tier.constant > 0) {
        prices.push(
          `${t('Additional charge')} ${formatTaskPrice(tier.constant)}/${t('request')}`
        )
      }
      segments.push({
        text: `${formatTierLabel(tier.label, t) || t('Default')} · ${prices.join(' · ')}`,
      })
    } else {
      segments.push({
        text: `${t('Dynamic Pricing')} · ${formatTierLabel(other.matched_tier, t) || t('Special billing expression')}`,
        muted: true,
      })
    }
  } else if (isTieredExpr) {
    if (tieredSummary) {
      const baseEntries = tieredSummary.priceEntries
        .filter((entry) => ['inputPrice', 'outputPrice'].includes(entry.field))
        .map((entry) => formatPriceCompact(entry.price * groupPriceRatio))
      if (baseEntries.length > 0) {
        const tierLabel =
          formatTierLabel(tieredSummary.tier.label, t) || t('Default')
        segments.push({
          text: `${tierLabel} · ${formatPriceList(baseEntries, true)}`,
        })
      }

      const cacheEntries = tieredSummary.priceEntries
        .filter((entry) =>
          [
            'cacheReadPrice',
            'cacheCreatePrice',
            'cacheCreate1hPrice',
            'cacheCreate12hPrice',
          ].includes(entry.field)
        )
        .map((entry) => {
          return `${t(entry.shortLabel)} ${formatPrice(entry.price * groupPriceRatio)}`
        })
      if (cacheEntries.length > 0) {
        segments.push({
          text: cacheEntries.join(' · '),
          muted: true,
        })
      }

      const otherEntries = tieredSummary.priceEntries
        .filter(
          (entry) =>
            ![
              'inputPrice',
              'outputPrice',
              'cacheReadPrice',
              'cacheCreatePrice',
              'cacheCreate1hPrice',
              'cacheCreate12hPrice',
            ].includes(entry.field)
        )
        .map((entry) =>
          entry.unit
            ? `${formatTierLabel(tieredSummary.tier.label, t) || t('Default')} · ${t(entry.shortLabel)} ${formatPriceCompact(entry.price * groupPriceRatio)}/${t(entry.unit)}`
            : `${t(entry.shortLabel)} ${formatPrice(entry.price * groupPriceRatio)}`
        )
      if (otherEntries.length > 0) {
        segments.push({
          text: otherEntries.join(' · '),
          muted: true,
        })
      }
    } else {
      segments.push({
        text: `${t('Dynamic Pricing')} · ${formatTierLabel(other.matched_tier, t) || t('Special billing expression')}`,
        muted: true,
      })
    }
  } else {
    const isPerCall = isPerCallBilling(other.model_price)
    if (isPerCall) {
      const modelPrice = other.model_price ?? 0
      segments.push({
        text: `${t('Per-call')} · ${formatVisiblePrice(modelPrice * groupPriceRatio)}`,
      })
    } else if (other.model_ratio != null) {
      const inputPriceUSD = other.model_ratio * 2.0 * groupPriceRatio
      const baseEntries = [formatPriceCompact(inputPriceUSD)]
      if (other.completion_ratio != null) {
        baseEntries.push(
          formatPriceCompact(inputPriceUSD * other.completion_ratio)
        )
      }
      segments.push({
        text: `${t('Standard')} · ${formatPriceList(baseEntries, true)}`,
      })

      if (hasAnyCacheTokens(other)) {
        const cacheEntries = [
          other.cache_ratio != null && other.cache_ratio !== 1
            ? formatPriceCompact(inputPriceUSD * other.cache_ratio)
            : null,
          other.cache_creation_ratio != null && other.cache_creation_ratio !== 1
            ? formatPriceCompact(inputPriceUSD * other.cache_creation_ratio)
            : null,
          other.cache_creation_ratio_1h != null &&
          other.cache_creation_ratio_1h !== 0
            ? formatPriceCompact(inputPriceUSD * other.cache_creation_ratio_1h)
            : null,
          other.cache_creation_ratio_12h != null &&
          other.cache_creation_ratio_12h !== 0
            ? formatPriceCompact(inputPriceUSD * other.cache_creation_ratio_12h)
            : null,
        ].filter(Boolean) as string[]

        if (cacheEntries.length > 0) {
          segments.push({
            text: `${t('Cache')} ${formatPriceList(cacheEntries, false)}`,
            muted: true,
          })
        }
      }
    } else {
      const userGroupRatio = other.user_group_ratio
      const groupRatio = other.group_ratio
      const isUserGroup =
        userGroupRatio != null &&
        Number.isFinite(userGroupRatio) &&
        userGroupRatio !== -1
      const effectiveRatio = isUserGroup ? userGroupRatio : groupRatio
      const ratioLabel = isUserGroup
        ? t('User Exclusive Ratio')
        : t('Group Ratio')

      if (
        canViewGroupRatio &&
        effectiveRatio != null &&
        Number.isFinite(effectiveRatio)
      ) {
        segments.push({
          text: `${ratioLabel} ${formatRatioCompact(effectiveRatio)}x`,
        })
      }
    }
  }

  if (other.is_system_prompt_overwritten) {
    segments.push({
      text: t('System Prompt Override'),
      danger: true,
    })
  }

  return segments
}

interface UseCommonLogsColumnsOptions {
  canFetchUserDetails?: boolean
  showUserColumn?: boolean
  showChannelColumn?: boolean
  canViewChannelDetails?: boolean
  canViewGroupRatio?: boolean
  isRoot?: boolean
  showBillingSource?: boolean
}

export function useCommonLogsColumns(
  isAdmin: boolean,
  options: UseCommonLogsColumnsOptions | boolean = {}
): ColumnDef<UsageLog>[] {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const demoMode = useDemoMode()
  const currentUserRole = useAuthStore((state) => state.auth.user?.role)
  const isSuperAdmin = (currentUserRole ?? 0) >= ROLE.SUPER_ADMIN
  // Accept the upstream `isRoot` boolean shorthand alongside the local options object.
  const resolvedOptions: UseCommonLogsColumnsOptions =
    typeof options === 'boolean' ? { isRoot: options } : options
  const canFetchUserDetails = resolvedOptions.canFetchUserDetails ?? isAdmin
  const showUserColumn = resolvedOptions.showUserColumn ?? isAdmin
  const showChannelColumn = resolvedOptions.showChannelColumn ?? isAdmin
  const canViewChannelDetails = resolvedOptions.canViewChannelDetails ?? isAdmin
  const canViewGroupRatio = resolvedOptions.canViewGroupRatio ?? isAdmin
  const isRoot = resolvedOptions.isRoot ?? false
  const showBillingSource = resolvedOptions.showBillingSource ?? false
  const currency = useSystemConfigStore((state) => state.config.currency)

  return useMemo(() => {
    // Price formatters read this store indirectly; keep it in the render identity.
    void currency
    const columns: ColumnDef<UsageLog>[] = [
      {
        accessorKey: 'created_at',
        header: t('Time'),
        cell: ({ row }) => {
          const log = row.original
          const timestamp = row.getValue('created_at') as number
          const config = getLogTypeConfig(log.type, parseLogOther(log.other))

          return (
            <div className='flex min-w-0 flex-col gap-0.5'>
              <span className='truncate font-mono text-xs tabular-nums'>
                {formatTimestampToDate(timestamp)}
              </span>
              <StatusBadge
                label={t(config.label)}
                variant={config.color as StatusBadgeProps['variant']}
                size='sm'
                copyable={false}
                className='-ml-1.5 !text-xs [&_span]:!text-xs'
              />
            </div>
          )
        },
        filterFn: (row, _id, value) => {
          if (!Array.isArray(value) || value.length === 0) return true
          if (value.includes(LOG_TYPE_ALL_VALUE)) return true
          return value.includes(String(row.original.type))
        },
        enableHiding: false,
        size: 145,
      },
    ]

    if (showUserColumn) {
      columns.push({
        id: 'user',
        header: t('User'),
        size: 140,
        accessorFn: (row) => row.username,
        cell: function UserCell({ row }) {
          const { sensitiveVisible } = useUsageLogsContext()
          const log = row.original
          return (
            <LogUserCell
              userId={log.user_id}
              username={log.username}
              displayName={log.display_name}
              avatarUrl={log.avatar_url || undefined}
              openId={log.open_id || undefined}
              gender={log.gender}
              canFetchUserDetails={canFetchUserDetails}
              sensitiveVisible={sensitiveVisible}
            />
          )
        },
      })
    }

    columns.push(
      {
        accessorKey: 'model_name',
        header: t('Model'),
        cell: function ModelCell({ row }) {
          const log = row.original
          if (!isDisplayableLogType(log.type)) return null

          const modelInfo = formatModelName(log)
          const requestPlugins = parseLogOther(log.other)?.request_plugins

          return (
            <div className='flex min-w-0 flex-col items-start gap-0.5'>
              <ModelBadge
                modelName={modelInfo.name}
                actualModel={modelInfo.actualModel}
                responseModel={modelInfo.responseModel}
                truncateText
              />
              {requestPlugins?.length ? (
                <RequestPluginLogMarker items={requestPlugins} />
              ) : null}
            </div>
          )
        },
        meta: { mobileTitle: true },
        size: 200,
      },
      {
        accessorKey: 'use_time',
        header: t('Timing / First Token'),
        cell: ({ row }) => {
          const log = row.original
          if (!isTimingLogType(log.type)) return null

          const useTime = row.getValue('use_time') as number
          const other = parseLogOther(log.other)
          const frt = other?.frt
          const tokensPerSecond =
            useTime > 0 && log.completion_tokens > 0
              ? log.completion_tokens / useTime
              : null
          const timeVariant = getResponseTimeColor(
            useTime,
            log.completion_tokens
          )
          const frtVariant = frt
            ? getFirstResponseTimeColor(frt / 1000)
            : 'neutral'
          let streamLabel = log.is_stream ? t('Stream') : t('Non-stream')
          if (other?.is_task === true) {
            streamLabel = t('Async')
          }

          const timingBgMap: Record<string, string> = {
            success:
              'border border-emerald-200/40 bg-emerald-50/35 !text-emerald-600 dark:border-emerald-900/40 dark:bg-emerald-950/15 dark:!text-emerald-400',
            warning:
              'border border-amber-200/45 bg-amber-50/35 !text-amber-600 dark:border-amber-900/40 dark:bg-amber-950/15 dark:!text-amber-400',
            danger:
              'border border-rose-200/50 bg-rose-50/35 !text-red-600 dark:border-rose-900/40 dark:bg-rose-950/15 dark:!text-red-400',
            neutral:
              'border border-border/60 bg-muted/30 dark:border-border/40 dark:bg-muted/20',
          }

          return (
            <div className='flex flex-col gap-1'>
              <div className='flex flex-wrap items-center gap-1.5'>
                <StatusBadge
                  label={formatUseTime(useTime)}
                  variant={timeVariant as StatusBadgeProps['variant']}
                  size='sm'
                  copyable={false}
                  opticalCenter
                  className={cn(
                    'rounded-md font-mono',
                    timingBgMap[timeVariant]
                  )}
                />
                {log.is_stream &&
                  (frt != null && frt > 0 ? (
                    <StatusBadge
                      label={formatUseTime(frt / 1000)}
                      variant={frtVariant as StatusBadgeProps['variant']}
                      size='sm'
                      showDot={false}
                      copyable={false}
                      opticalCenter
                      className={cn(
                        'rounded-md font-mono',
                        timingBgMap[frtVariant]
                      )}
                    />
                  ) : (
                    <StatusBadge
                      label='N/A'
                      variant='neutral'
                      size='sm'
                      showDot={false}
                      copyable={false}
                      opticalCenter
                      className={cn(
                        'rounded-md font-mono',
                        timingBgMap.neutral
                      )}
                    />
                  ))}
              </div>
              <div className='flex items-center gap-1 [font-family:var(--font-body)] !text-xs leading-none'>
                <span className='text-muted-foreground/60 [font-family:var(--font-body)] !text-xs leading-none'>
                  {streamLabel}
                  {tokensPerSecond != null && (
                    <>
                      {' · '}
                      <span className='tabular-nums'>
                        {Math.round(tokensPerSecond)}
                      </span>
                      {' t/s'}
                    </>
                  )}
                </span>
                {log.is_stream &&
                  other?.stream_status &&
                  other.stream_status.status !== 'ok' && (
                    <Tooltip>
                      <TooltipTrigger
                        render={<CircleAlert className='size-3 text-red-500' />}
                      />
                      <TooltipContent>
                        <div className='space-y-0.5 text-xs'>
                          <p>
                            {t('Stream Status')}: {t('Error')}
                          </p>
                          <p>{other.stream_status.end_reason || 'unknown'}</p>
                          {(other.stream_status.error_count ?? 0) > 0 && (
                            <p>
                              {t('Soft Errors')}:{' '}
                              {other.stream_status.error_count}
                            </p>
                          )}
                        </div>
                      </TooltipContent>
                    </Tooltip>
                  )}
              </div>
            </div>
          )
        },
        size: 130,
      },

      {
        accessorKey: 'prompt_tokens',
        header: t('Tokens', { context: 'usage' }),
        cell: function TokenCell({ row }) {
          const [open, setOpen] = useState(false)
          const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
            undefined
          )

          const cancelClose = () => {
            clearTimeout(closeTimer.current)
            closeTimer.current = undefined
          }
          const scheduleClose = () => {
            cancelClose()
            closeTimer.current = setTimeout(() => setOpen(false), 150)
          }

          useEffect(() => () => clearTimeout(closeTimer.current), [])

          const log = row.original
          if (!isDisplayableLogType(log.type)) return null

          const other = parseLogOther(log.other)

          const promptTokens = log.prompt_tokens || 0
          const completionTokens = log.completion_tokens || 0
          if (promptTokens === 0 && completionTokens === 0) {
            return <span className='text-muted-foreground text-xs'>-</span>
          }

          const cacheReadTokens = other?.cache_tokens || 0
          const cacheWrite5m = other?.cache_creation_tokens_5m || 0
          const cacheWrite1h = other?.cache_creation_tokens_1h || 0
          const cacheWrite12h = other?.cache_creation_tokens_12h || 0
          const hasSplitCache =
            cacheWrite5m > 0 || cacheWrite1h > 0 || cacheWrite12h > 0
          const cacheWriteTokens = hasSplitCache
            ? cacheWrite5m + cacheWrite1h + cacheWrite12h
            : other?.cache_creation_tokens || 0
          const usageSemantic = other?.usage_semantic?.trim().toLowerCase()
          const isAnthropic =
            usageSemantic === 'anthropic' ||
            (!usageSemantic && other?.claude === true)
          // Anthropic input excludes cache reads/writes; OpenAI input includes them.
          const totalInputTokens = isAnthropic
            ? promptTokens + cacheReadTokens + cacheWriteTokens
            : promptTokens
          const cacheHitRate =
            totalInputTokens > 0 &&
            cacheReadTokens >= 0 &&
            cacheReadTokens + cacheWriteTokens <= totalInputTokens
              ? cacheReadTokens / totalInputTokens
              : null

          return (
            <Popover
              open={open}
              onOpenChange={(nextOpen) => {
                cancelClose()
                setOpen(nextOpen)
              }}
            >
              <PopoverTrigger
                onMouseEnter={cancelClose}
                onMouseLeave={scheduleClose}
                className='focus-visible:outline-ring flex cursor-pointer flex-col gap-0.5 rounded-sm text-left focus-visible:outline-2'
              >
                <span className='font-mono text-xs font-medium tabular-nums'>
                  {formatNumber(promptTokens, locale)} /{' '}
                  {formatNumber(completionTokens, locale)}
                </span>
                {(cacheReadTokens > 0 || cacheWriteTokens > 0) && (
                  <span
                    data-table-text='secondary'
                    className='flex flex-wrap items-center gap-1 text-xs'
                  >
                    {cacheReadTokens > 0 && (
                      <span className='text-muted-foreground/60'>
                        ↓ {formatNumber(cacheReadTokens, locale)}
                      </span>
                    )}
                    {cacheWriteTokens > 0 && (
                      <span className='text-muted-foreground/60'>
                        ↑ {formatNumber(cacheWriteTokens, locale)}
                      </span>
                    )}
                  </span>
                )}
              </PopoverTrigger>
              <PopoverContent
                side='top'
                onMouseEnter={cancelClose}
                onMouseLeave={scheduleClose}
                className='bg-foreground text-background w-fit rounded-md px-3 py-1.5 text-xs [&>[data-slot=token-breakdown]]:w-[12rem]'
              >
                <TokenBreakdownTooltipContent
                  unit='count'
                  inputTokens={promptTokens}
                  outputTokens={completionTokens}
                  cacheReadTokens={cacheReadTokens}
                  cacheWriteTokens={cacheWriteTokens}
                  cacheHitRate={cacheHitRate}
                />
              </PopoverContent>
            </Popover>
          )
        },
        size: 165,
      },

      {
        accessorKey: 'quota',
        header: t('Cost'),
        cell: function CostCell({ row }) {
          const { sensitiveVisible } = useUsageLogsContext()
          const log = row.original
          if (!isDisplayableLogType(log.type)) return null

          const quota = row.getValue('quota') as number
          const other = parseLogOther(log.other)
          return (
            <LogCostDisplay
              quota={quota}
              other={other}
              showBillingSource={showBillingSource}
              amountMask={sensitiveVisible ? undefined : SENSITIVE_COST_MASK}
            />
          )
        },
        size: 110,
      }
    )

    if (showChannelColumn) {
      columns.push({
        id: 'channel',
        header: t('Channel'),
        accessorFn: (row) => row.channel,
        cell: function ChannelCell({ row }) {
          const { sensitiveVisible, setAffinityTarget, setAffinityDialogOpen } =
            useUsageLogsContext()
          const log = row.original
          if (!isDisplayableLogType(log.type)) return null
          const other = parseLogOther(log.other)
          const affinity = isAdmin ? other?.admin_info?.channel_affinity : null
          const rawUseChannel = isAdmin
            ? (other?.admin_info?.use_channel ?? [])
            : []
          const useChannel = Array.isArray(rawUseChannel)
            ? rawUseChannel.map(String).filter(Boolean)
            : []
          const hasRetryChain = useChannel.length > 1
          const visibleChannelChain = demoMode
            ? useChannel.map(() => DEMO_MODE_MASK)
            : useChannel
          const channelChain = hasRetryChain
            ? visibleChannelChain.join(' → ')
            : undefined
          const channelDisplay = getUsageLogChannelDisplay(
            log.channel_name,
            log.channel,
            sensitiveVisible,
            demoMode
          )
          const multiKeyIndex = isAdmin
            ? other?.admin_info?.multi_key_index
            : null
          const showMultiKeyIndex =
            isAdmin &&
            other?.admin_info?.is_multi_key === true &&
            typeof multiKeyIndex === 'number' &&
            Number.isFinite(multiKeyIndex)
          return (
            <Tooltip>
              <TooltipTrigger
                render={<div className='flex max-w-[120px] flex-col gap-0.5' />}
              >
                <div className='relative inline-flex w-fit max-w-full flex-wrap items-center gap-1'>
                  <StatusBadge
                    label={channelDisplay.id}
                    copyable={!demoMode}
                    copyText={String(log.channel)}
                    size='sm'
                    showDot={false}
                    className='text-muted-foreground/70 font-mono'
                  />
                  {showMultiKeyIndex && (
                    <StatusBadge
                      label={String(multiKeyIndex)}
                      size='sm'
                      showDot={false}
                      copyable={false}
                      variant='neutral'
                      className='h-5 min-w-5 justify-center rounded-full px-1 font-mono text-xs'
                      aria-label={`${t('Key')} ${multiKeyIndex}`}
                    />
                  )}
                  {hasRetryChain && (
                    <Popover>
                      <PopoverTrigger
                        render={
                          <button
                            type='button'
                            className='text-muted-foreground hover:text-foreground focus-visible:ring-ring inline-flex size-5 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:ring-2 focus-visible:outline-none'
                            aria-label={t('Retry Chain')}
                            onClick={(e) => e.stopPropagation()}
                          />
                        }
                      >
                        <GitBranch
                          className='size-3.5 text-amber-500'
                          aria-hidden='true'
                        />
                      </PopoverTrigger>
                      <PopoverContent
                        side='top'
                        align='start'
                        className='w-64 text-xs'
                      >
                        <div className='flex flex-col gap-1'>
                          <p className='font-medium'>{t('Retry Chain')}</p>
                          <p className='text-muted-foreground font-mono break-all'>
                            {channelChain}
                          </p>
                        </div>
                      </PopoverContent>
                    </Popover>
                  )}
                  {affinity && (
                    <button
                      type='button'
                      className='absolute -top-1 -right-1 leading-none text-amber-500'
                      onClick={(e) => {
                        e.stopPropagation()
                        setAffinityTarget({
                          rule_name: affinity.rule_name || '',
                          using_group:
                            affinity.using_group ||
                            affinity.selected_group ||
                            '',
                          key_hint: affinity.key_hint || '',
                          key_fp: affinity.key_fp || '',
                        })
                        setAffinityDialogOpen(true)
                      }}
                    >
                      <Sparkles className='size-3 fill-current' />
                    </button>
                  )}
                </div>
                {channelDisplay.name && (
                  <span className='text-muted-foreground/70 truncate [font-family:var(--font-body)] !text-xs'>
                    {channelDisplay.name}
                  </span>
                )}
              </TooltipTrigger>
              <TooltipContent>
                <div className='space-y-1'>
                  <p>{channelDisplay.tooltip}</p>
                  {channelChain && (
                    <p className='text-muted-foreground text-xs'>
                      {t('Chain')}: {channelChain}
                    </p>
                  )}
                  {showMultiKeyIndex && (
                    <p className='text-muted-foreground text-xs'>
                      {t('Key')}: {multiKeyIndex}
                    </p>
                  )}
                  {affinity && (
                    <div className='border-t pt-1 text-xs'>
                      <p className='font-medium'>{t('Channel Affinity')}</p>
                      <p>
                        {t('Rule')}: {affinity.rule_name || '-'}
                      </p>
                      <p>
                        {t('Group')}:{' '}
                        {sensitiveVisible
                          ? affinity.using_group ||
                            affinity.selected_group ||
                            '-'
                          : '••••'}
                      </p>
                    </div>
                  )}
                </div>
              </TooltipContent>
            </Tooltip>
          )
        },
        size: 90,
        maxSize: 90,
      })
    }

    if (isSuperAdmin) {
      columns.push({
        id: 'request_content',
        accessorFn: (row) => row.request_id,
        header: t('Request Content'),
        cell: function RequestContentCell({ row }) {
          const [dialogOpen, setDialogOpen] = useState(false)
          const { sensitiveVisible } = useUsageLogsContext()
          const log = row.original
          const requestMessage = useRequestMessage(log.request_id)
          // Reserve the same width before and after request messages load.
          if (demoMode) {
            return (
              <span className='text-muted-foreground block w-[190px] max-w-full !font-normal'>
                ***
              </span>
            )
          }
          if (!sensitiveVisible) {
            return (
              <span className='text-muted-foreground/40 block w-[190px] max-w-full !font-normal'>
                ••••
              </span>
            )
          }
          if (!requestMessage) {
            return (
              <span className='text-muted-foreground/40 block w-[190px] max-w-full !font-normal'>
                —
              </span>
            )
          }

          const other = parseLogOther(log.other)
          const messages = parseUserMessages(requestMessage.user_content)
          const latestMessage = messages.at(-1) ?? ''

          return (
            <>
              <button
                type='button'
                className='group flex w-[190px] max-w-full min-w-0 items-center gap-1 text-left text-xs !font-normal'
                onClick={() => setDialogOpen(true)}
                aria-label={t('Click to view the full conversation')}
              >
                <span className='text-muted-foreground min-w-0 flex-1 truncate !font-normal hover:underline'>
                  {latestMessage}
                </span>
                {messages.length > 1 && (
                  <span className='text-muted-foreground/40 shrink-0 !font-normal'>
                    +{messages.length - 1}
                  </span>
                )}
              </button>
              <RequestContentDialog
                requestMessage={requestMessage}
                log={log}
                user={{
                  id: log.user_id,
                  username: log.username,
                  display_name: log.display_name || log.username,
                  avatar_url: log.avatar_url || undefined,
                  quota: 0,
                  used_quota: 0,
                  sub_quota_used: 0,
                  sub_quota_total: 0,
                  request_count: 0,
                  group: '',
                  status: 1,
                  role: 1,
                  open_id: log.open_id || undefined,
                  gender: log.gender,
                }}
                other={other}
                open={dialogOpen}
                onOpenChange={setDialogOpen}
              />
            </>
          )
        },
        size: 200,
        maxSize: 220,
      })
    }

    columns.push({
      id: 'user_agent',
      accessorFn: (row) => parseLogOther(row.other)?.user_agent ?? '',
      header: t('Client'),
      cell: function ClientCell({ row }) {
        const { sensitiveVisible } = useUsageLogsContext()
        const log = row.original
        if (!isDisplayableLogType(log.type)) return null

        const other = parseLogOther(log.other)
        const client = other?.user_agent
        return (
          <div className='flex max-w-[150px] min-w-0 flex-col gap-0.5'>
            {client ? (
              <TextTooltip
                content={client}
                onlyWhenOverflow
                contentClassName='max-w-md font-mono text-xs break-all'
              >
                <span className='text-muted-foreground/85 block truncate font-mono text-xs !font-normal'>
                  {client}
                </span>
              </TextTooltip>
            ) : (
              <span className='text-muted-foreground/40 !font-normal'>—</span>
            )}
            {isTimingLogType(log.type) && (
              <LogRequestTransportBadge
                requestId={log.request_id}
                requestPath={other?.request_path}
                requestSize={other?.request_size}
                notice={
                  isSuperAdmin && !demoMode && sensitiveVisible && other
                    ? { log, other }
                    : undefined
                }
              />
            )}
          </div>
        )
      },
      size: 150,
      maxSize: 180,
    })

    columns.push(
      {
        accessorKey: 'ip',
        header: t('IP Address'),
        cell: function IpAddressCell({ row }) {
          const { sensitiveVisible } = useUsageLogsContext()
          return (
            <LogIpAddress
              ipAddress={row.original.ip}
              sensitiveVisible={sensitiveVisible}
            />
          )
        },
        size: 140,
      },
      {
        accessorKey: 'token_name',
        header: t('Token'),
        cell: function TokenNameCell({ row }) {
          const { sensitiveVisible } = useUsageLogsContext()
          const log = row.original
          if (!isDisplayableLogType(log.type)) return null
          const tokenName = logTokenName(log, t)
          if (!tokenName) return null
          const other = parseLogOther(log.other)
          const displayName = sensitiveVisible ? tokenName : '••••'
          let group = log.group
          if (!group) group = other?.group || ''
          const metaParts: string[] = []
          const groupRatioText = demoMode
            ? null
            : getGroupRatioText(other, canViewGroupRatio)
          if (group) {
            metaParts.push(sensitiveVisible ? group : '••••')
          }
          if (groupRatioText) metaParts.push(groupRatioText)
          return (
            <div className='flex max-w-[95px] min-w-0 flex-col gap-0.5'>
              <StatusBadge
                label={displayName}
                icon={KeyRound}
                copyText={sensitiveVisible ? log.token_name : undefined}
                size='sm'
                showDot={false}
                className='border-border/60 bg-muted/30 text-foreground h-6 max-w-full gap-1.5 overflow-hidden rounded-md border px-2 py-0.5 [font-family:var(--font-body)] font-normal [&>span]:truncate'
              />
              {metaParts.length > 0 && (
                <TextTooltip content={metaParts.join(' · ')} onlyWhenOverflow>
                  <span className='text-muted-foreground/60 truncate [font-family:var(--font-body)] !text-xs'>
                    {metaParts.join(' · ')}
                  </span>
                </TextTooltip>
              )}
            </div>
          )
        },
        size: 95,
        maxSize: 95,
      },
      {
        accessorKey: 'content',
        header: t('Details'),
        cell: function DetailsCell({ row }) {
          const { t, i18n } = useTranslation()
          const [dialogOpen, setDialogOpen] = useState(false)
          const { sensitiveVisible } = useUsageLogsContext()
          const log = row.original
          const other = parseLogOther(log.other)

          const pricingData = usePricingData(
            log.type === 2 &&
              other?.is_task === true &&
              other.billing_mode === 'tiered_expr'
          )
          useEffect(() => {
            if (!sensitiveVisible) {
              setDialogOpen(false)
            }
          }, [sensitiveVisible])

          const usageSchema = pluginUsageSchema(
            pricingData.models.find(
              (model) => model.model_name === log.model_name
            ),
            other?.admin_info?.task_plugin?.key
          )
          const segments = buildDetailSegments(
            log,
            other,
            t,
            isAdmin,
            canViewGroupRatio,
            demoMode,
            sensitiveVisible,
            i18n.language,
            usageSchema
          )
          const primary = segments[0]
          const hasMore = segments.length > 1
          const isErrorLog = log.type === LOG_TYPE_ENUM.ERROR

          let primaryTextClassName = 'text-foreground'
          if (primary?.muted) {
            primaryTextClassName = 'text-muted-foreground/60'
          } else if (primary?.danger || isErrorLog) {
            primaryTextClassName = 'text-red-600 dark:text-red-400'
          }
          let contentTextClassName = 'text-muted-foreground'
          if (isErrorLog) {
            contentTextClassName = 'text-red-600 dark:text-red-400'
          }
          let detailContent = (
            <span className='text-muted-foreground/40 !font-normal'>—</span>
          )
          if (log.content) {
            detailContent = (
              <TextTooltip
                content={renderLogContent(other, t) ?? log.content}
                onlyWhenOverflow
              >
                <span
                  className={cn(
                    'truncate hover:underline',
                    contentTextClassName
                  )}
                >
                  {renderLogContent(other, t) ?? log.content}
                </span>
              </TextTooltip>
            )
          }
          if (primary) {
            detailContent = (
              <TextTooltip content={primary.text} onlyWhenOverflow>
                <span
                  className={cn(
                    'truncate leading-snug hover:underline',
                    primaryTextClassName
                  )}
                >
                  {primary.text}
                  {hasMore && (
                    <span className='text-muted-foreground/40 ml-0.5 !font-normal'>
                      +{segments.length - 1}
                    </span>
                  )}
                </span>
              </TextTooltip>
            )
          }

          return (
            <>
              <button
                type='button'
                className='group flex w-full max-w-[160px] min-w-0 items-center gap-1 text-left text-xs'
                onClick={() => {
                  if (sensitiveVisible) setDialogOpen(true)
                }}
                aria-label={t('Click to view full details')}
                aria-disabled={!sensitiveVisible}
              >
                {detailContent}
              </button>
              <DetailsDialog
                log={log}
                isAdmin={isAdmin}
                canViewChannelDetails={canViewChannelDetails}
                canViewGroupRatio={canViewGroupRatio}
                isRoot={isRoot}
                open={sensitiveVisible && dialogOpen}
                onOpenChange={setDialogOpen}
              />
            </>
          )
        },
        size: 165,
        maxSize: 185,
        meta: { pinned: 'right' as const },
      }
    )

    return columns
  }, [
    t,
    locale,
    currency,
    demoMode,
    isSuperAdmin,
    isAdmin,
    canFetchUserDetails,
    showUserColumn,
    showChannelColumn,
    canViewChannelDetails,
    canViewGroupRatio,
    isRoot,
    showBillingSource,
  ])
}
