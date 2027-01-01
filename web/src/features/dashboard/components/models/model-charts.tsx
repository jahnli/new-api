import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { TextTooltip } from '@/components/text-tooltip'
import { TokenBreakdownTooltipContent } from '@/components/token-breakdown-tooltip-content'
import { Skeleton } from '@/components/ui/skeleton'
import { getUserQuotaDates } from '@/features/dashboard/api'
import { DEFAULT_TIME_GRANULARITY } from '@/features/dashboard/constants'
import {
  buildQueryParams,
  dashboardTimeRange,
  getDefaultDays,
  processChartData,
} from '@/features/dashboard/lib'
import { aggregateUsage } from '@/features/dashboard/lib/charts'
import { calculateDashboardStats } from '@/features/dashboard/lib/stats'
import type {
  AnalyticsMetric,
  DashboardChartPreferences,
  DashboardFilters,
} from '@/features/dashboard/types'
import { toIntlLocale } from '@/i18n/languages'
import { ROLE } from '@/lib/roles'
import { requireServerSuccess } from '@/lib/server-error-message'
import { useThemeColor } from '@/lib/theme-color'
import { useThemeRadiusPx } from '@/lib/theme-radius'
import { useAuthStore } from '@/stores/auth-store'

import { CacheRateCharts } from '../ui/cache-rate-charts'
import { UsageBreakdown } from '../ui/usage-breakdown'
import { ConsumptionDistributionChart } from './consumption-distribution-chart'
import { LogStatCards } from './log-stat-cards'

export function ModelCharts(props: {
  filters: DashboardFilters
  preferences: DashboardChartPreferences
}) {
  const { t, i18n } = useTranslation()
  const labelColor = useThemeColor('--foreground')
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const user = useAuthStore((state) => state.auth.user)
  const admin = (user?.role ?? 0) >= ROLE.ADMIN
  const radius = useThemeRadiusPx('--radius-md')
  const [metric, setMetric] = useState<AnalyticsMetric>('requests')
  const granularity = props.filters.time_granularity ?? DEFAULT_TIME_GRANULARITY
  const range = useMemo(
    () => dashboardTimeRange(getDefaultDays(granularity), props.filters),
    [granularity, props.filters]
  )
  const username = admin ? props.filters.username : undefined
  const query = useQuery({
    queryKey: ['dashboard', 'models', user?.id, admin, username, range],
    queryFn: async () =>
      requireServerSuccess(
        await getUserQuotaDates(
          buildQueryParams(range, { time_granularity: granularity, username }),
          admin
        )
      ).data,
    staleTime: 60_000,
  })
  const charts = useMemo(() => {
    if (metric === 'cacheRate') {
      return aggregateUsage(
        query.data ?? [],
        'model_name',
        granularity,
        metric,
        t,
        range
      )
    }
    return processChartData(query.data ?? [], granularity, t, radius, {
      range,
      metric,
      locale,
      labelColor,
    })
  }, [query.data, granularity, t, radius, range, metric, locale, labelColor])

  if (query.isLoading) {
    return (
      <Skeleton
        aria-busy
        className='h-96 w-full rounded-[min(1.5rem,var(--radius)*2.5)]'
      />
    )
  }
  if (query.isError) {
    return (
      <ErrorState
        title={t('Failed to query statistics')}
        description={query.error.message}
        onRetry={() => void query.refetch()}
      />
    )
  }
  const stats = calculateDashboardStats(query.data ?? [])
  const scope = admin ? username || t('All users') : t('Personal')
  let chart
  if ('timeline' in charts) {
    chart = <CacheRateCharts data={charts} dimension='model' limit={10} />
  } else if (metric !== 'cacheRate' && charts.totals[metric] > 0) {
    chart = (
      <ConsumptionDistributionChart
        key={
          props.preferences.modelAnalyticsChart +
          props.preferences.consumptionDistributionChart
        }
        charts={charts}
        preferences={props.preferences}
        metric={metric}
      />
    )
  } else {
    chart = (
      <EmptyState
        bordered
        className='min-h-32 rounded-[min(1.5rem,var(--radius)*2.5)] p-4'
        title={t('No data available')}
        description={
          metric === 'cacheRead' || metric === 'cacheWrite'
            ? t(
                'Cache usage is recorded only after the upgrade; historical data is not backfilled.'
              )
            : undefined
        }
      />
    )
  }
  return (
    <div className='space-y-3'>
      <LogStatCards
        totals={charts.totals}
        range={range}
        scope={scope}
        granularity={granularity}
        metric={metric}
        onMetricChange={setMetric}
      />
      <TextTooltip
        content={
          <TokenBreakdownTooltipContent
            totalTokens={stats.totalTokens}
            inputTokens={stats.totalInputTokens}
            outputTokens={stats.totalOutputTokens}
            cacheReadTokens={stats.totalCacheReadTokens}
            cacheWriteTokens={stats.totalCacheWriteTokens}
          />
        }
      >
        <span className='text-muted-foreground inline-flex cursor-help text-xs underline decoration-dotted underline-offset-4'>
          {t('Total Tokens')} · {t('View details')}
        </span>
      </TextTooltip>
      {chart}
      {charts.rows.length > 0 && (
        <UsageBreakdown
          dimension='model'
          rows={charts.rows}
          totals={charts.totals}
          metric={metric}
        />
      )}
    </div>
  )
}
