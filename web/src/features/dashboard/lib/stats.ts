import { formatCompactNumber, formatNumber } from '@/lib/format'

import type {
  DashboardFilters,
  QuotaDataItem,
  UsageRange,
  UsageTotals,
} from '../types'

export function emptyUsage(): UsageTotals {
  return {
    quota: 0,
    requests: 0,
    tokens: 0,
    cacheRead: 0,
    cacheWrite: 0,
    inputTokens: 0,
    rateReadTokens: 0,
  }
}

function numeric(value: number | undefined): number {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

// Cache counters are reported separately and can overlap prompt tokens.
export function usageValues(
  row: Omit<QuotaDataItem, 'created_at'>
): UsageTotals {
  const input = numeric(row.input_tokens)
  const read = row.cache_rate_read_tokens
  const measured =
    input > 0 && typeof read === 'number' && read >= 0 && read <= input
  return {
    quota: numeric(row.quota),
    requests: numeric(row.count),
    tokens:
      row.uncached_input_tokens == null && row.uncached_output_tokens == null
        ? numeric(row.token_used)
        : numeric(row.uncached_input_tokens) +
          numeric(row.uncached_output_tokens) +
          numeric(row.cache_read_tokens) +
          numeric(row.cache_write_tokens),
    cacheRead: Math.max(0, numeric(row.cache_read_tokens)),
    cacheWrite: Math.max(
      0,
      numeric(row.cache_write_tokens ?? row.cache_creation_tokens)
    ),
    inputTokens: measured ? input : 0,
    rateReadTokens: measured ? read : 0,
  }
}

export function addUsage(total: UsageTotals, values: UsageTotals): void {
  total.quota += values.quota
  total.requests += values.requests
  total.tokens += values.tokens
  total.cacheRead += values.cacheRead
  total.cacheWrite += values.cacheWrite
  total.inputTokens += values.inputTokens
  total.rateReadTokens += values.rateReadTokens
}

// Only abbreviate aggregate counts. Rates, table cells and tooltips stay precise.
export function formatUsageCount(
  value: number,
  locale?: Intl.LocalesArgument
): string {
  return value >= 10_000
    ? formatCompactNumber(value, locale)
    : formatNumber(value, locale)
}

export function cacheRate(totals: UsageTotals): number | null {
  if (totals.inputTokens <= 0) return null
  return (totals.rateReadTokens / totals.inputTokens) * 100
}

export function formatCacheRate(
  rate: number | null,
  locale?: Intl.LocalesArgument
): string {
  if (rate == null || !Number.isFinite(rate)) return '—'
  if (rate > 0 && rate < 0.01) return `<${formatNumber(0.01, locale)}%`
  if (rate > 99.99 && rate < 100) return `>${formatNumber(99.99, locale)}%`
  return `${formatNumber(rate, locale)}%`
}

// quota_data timestamps are the start of an hour, including the current
// partial hour. A rolling day contains exactly 24 such buckets.
export function dashboardTimeRange(
  days: number,
  filters?: DashboardFilters
): UsageRange {
  const end = Math.floor(
    (filters?.end_timestamp?.getTime() ?? Date.now()) / 1000
  )
  const firstHour = filters?.start_timestamp
    ? Math.floor(filters.start_timestamp.getTime() / 3600000)
    : Math.floor(end / 3600) - days * 24 + 1
  return { start_timestamp: firstHour * 3600, end_timestamp: end }
}

/**
 * Calculate aggregated statistics from quota data
 */
export function calculateDashboardStats(data: QuotaDataItem[]) {
  return data.reduce(
    (acc, item) => ({
      totalQuota: acc.totalQuota + (Number(item.quota) || 0),
      totalCount: acc.totalCount + (Number(item.count) || 0),
      totalInputTokens:
        acc.totalInputTokens + (Number(item.uncached_input_tokens) || 0),
      totalOutputTokens:
        acc.totalOutputTokens + (Number(item.uncached_output_tokens) || 0),
      totalTokens:
        acc.totalTokens +
        (Number(item.uncached_input_tokens) || 0) +
        (Number(item.uncached_output_tokens) || 0) +
        (Number(item.cache_read_tokens) || 0) +
        (Number(item.cache_write_tokens) || 0),
      totalCacheReadTokens:
        acc.totalCacheReadTokens +
        Math.max(0, Number(item.cache_read_tokens) || 0),
      totalCacheWriteTokens:
        acc.totalCacheWriteTokens +
        Math.max(0, Number(item.cache_write_tokens) || 0),
    }),
    {
      totalQuota: 0,
      totalCount: 0,
      totalInputTokens: 0,
      totalOutputTokens: 0,
      totalTokens: 0,
      totalCacheReadTokens: 0,
      totalCacheWriteTokens: 0,
    }
  )
}
