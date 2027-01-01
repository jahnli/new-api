import { useQuery } from '@tanstack/react-query'
import { VChart } from '@visactor/react-vchart'
import { Users } from 'lucide-react'
import { useMemo, useState, useCallback } from 'react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { IconBadge } from '@/components/ui/icon-badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { getUserQuotaDataByUsers } from '@/features/dashboard/api'
import {
  TIME_GRANULARITY_OPTIONS,
  TIME_RANGE_PRESETS,
} from '@/features/dashboard/constants'
import { useUsageMetrics } from '@/features/dashboard/hooks/use-dashboard-config'
import {
  dashboardTimeRange,
  getDefaultDays,
  granularityForRangeDays,
  saveUserGranularity,
  processUserChartData,
} from '@/features/dashboard/lib'
import { aggregateUsage } from '@/features/dashboard/lib/charts'
import type {
  AnalyticsMetric,
  DashboardFilters,
  UserChartsFilters,
} from '@/features/dashboard/types'
import { toIntlLocale } from '@/i18n/languages'
import { formatLogQuota, formatNumber } from '@/lib/format'
import { requireServerSuccess } from '@/lib/server-error-message'
import { useThemeColor } from '@/lib/theme-color'
import { useThemeRadiusPx } from '@/lib/theme-radius'
import type { TimeGranularity } from '@/lib/time'
import { useChartTheme } from '@/lib/use-chart-theme'
import { VCHART_OPTION } from '@/lib/vchart'
import { useAuthStore } from '@/stores/auth-store'

import { LogStatCards } from '../models/log-stat-cards'
import { CacheRateCharts } from '../ui/cache-rate-charts'
import { PanelWrapper } from '../ui/panel-wrapper'
import { UsageBreakdown } from '../ui/usage-breakdown'
import { UsageCount } from '../ui/usage-count'
import { UserRankChart } from './user-rank-chart'
import { renderUserTrendTooltip } from './user-rank-tooltip'

const TOP_USER_LIMIT_OPTIONS = [5, 10, 20, 50]

interface UserChartsProps {
  sharedFilters?: DashboardFilters
  filters: UserChartsFilters
  onFiltersChange: (filters: UserChartsFilters) => void
}

export function UserCharts(props: UserChartsProps) {
  const { t, i18n } = useTranslation()
  const labelColor = useThemeColor('--foreground')
  const cornerRadius = useThemeRadiusPx('--radius-md')
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const userId = useAuthStore((state) => state.auth.user?.id)
  const { themeReady, resolvedTheme } = useChartTheme()
  const [metric, setMetric] = useState<AnalyticsMetric>('quota')
  const metrics = useUsageMetrics()

  // The selection is owned by the dashboard parent so it persists across
  // sub-section switches; the rolling window is derived from the chosen range.
  const timeGranularity =
    props.sharedFilters?.time_granularity ?? props.filters.timeGranularity
  const selectedRange = props.filters.selectedRange
  const topUserLimit = props.filters.topUserLimit
  const onFiltersChange = props.onFiltersChange

  const timeRange = useMemo(
    () => dashboardTimeRange(selectedRange, props.sharedFilters),
    [selectedRange, props.sharedFilters]
  )

  const handleRangeChange = useCallback(
    (days: number) => {
      const timeGranularity = granularityForRangeDays(days)
      saveUserGranularity(timeGranularity)
      onFiltersChange({
        ...props.filters,
        selectedRange: days,
        timeGranularity,
      })
    },
    [onFiltersChange, props.filters]
  )

  const handleGranularityChange = useCallback(
    (g: TimeGranularity) => {
      saveUserGranularity(g)
      onFiltersChange({
        ...props.filters,
        timeGranularity: g,
        selectedRange: getDefaultDays(g),
      })
    },
    [onFiltersChange, props.filters]
  )

  const handleTopUserLimitChange = useCallback(
    (limit: number) => {
      onFiltersChange({ ...props.filters, topUserLimit: limit })
    },
    [onFiltersChange, props.filters]
  )

  const query = useQuery({
    queryKey: ['dashboard', 'user-quota', userId, timeRange],
    queryFn: async () =>
      requireServerSuccess(await getUserQuotaDataByUsers(timeRange)).data,
    staleTime: 60_000,
  })

  const chartData = useMemo(() => {
    if (metric === 'cacheRate') {
      return aggregateUsage(
        query.data ?? [],
        'username',
        timeGranularity,
        metric,
        t,
        timeRange
      )
    }
    return processUserChartData(
      query.data ?? [],
      timeGranularity,
      t,
      topUserLimit,
      {
        metric,
        range: timeRange,
        locale,
        labelColor,
        cornerRadius,
      }
    )
  }, [
    query.data,
    timeGranularity,
    t,
    topUserLimit,
    metric,
    timeRange,
    locale,
    labelColor,
    cornerRadius,
  ])
  let chart
  if ('timeline' in chartData) {
    chart = (
      <CacheRateCharts data={chartData} dimension='user' limit={topUserLimit} />
    )
  } else if (chartData.total > 0) {
    const format = (value: number) =>
      metric === 'quota' ? formatLogQuota(value) : <UsageCount value={value} />
    const charts = [
      { ranking: true, label: t('Ranking'), spec: chartData.spec_user_rank },
      { ranking: false, label: t('Trend'), spec: chartData.spec_user_trend },
    ]
    const topCount = chartData.topCount

    chart = (
      <div className='grid min-w-0 gap-3 xl:grid-cols-2'>
        {charts.map(({ label, spec, ranking }) => (
          <PanelWrapper
            key={label}
            className='min-w-0 rounded-[min(1.5rem,var(--radius)*2.5)]'
            contentClassName='p-2 sm:p-2'
            title={
              <span className='flex items-center gap-2'>
                <IconBadge tone='info' size='sm'>
                  <Users />
                </IconBadge>
                {metrics[metric].title} · {label}
              </span>
            }
            description={
              <>
                {t('Top {{count}}', { count: topCount })} ·{' '}
                {format(chartData.subtotal)} / {format(chartData.total)} (
                {formatNumber(
                  (chartData.subtotal / chartData.total) * 100,
                  locale
                )}
                %)
              </>
            }
          >
            <div
              role='img'
              aria-label={`${metrics[metric].title} · ${label}`}
              className='h-80 overflow-y-auto sm:h-96'
            >
              {themeReady && ranking && (
                <UserRankChart
                  users={chartData.rankUsers}
                  spec={{
                    ...spec,
                    ...(topCount > 12 && { height: topCount * 30 }),
                    axes: [
                      {
                        orient: 'left',
                        type: 'band',
                        label: { visible: false },
                        minWidth: 128,
                      },
                      ...spec.axes.slice(1),
                    ],
                    theme: resolvedTheme,
                    background: 'transparent',
                  }}
                />
              )}
              {themeReady && !ranking && (
                <VChart
                  key={[metric, topUserLimit, resolvedTheme].join('-')}
                  spec={{
                    ...spec,
                    theme: resolvedTheme,
                    background: 'transparent',
                  }}
                  tooltipRender={renderUserTrendTooltip}
                  option={VCHART_OPTION}
                />
              )}
              {!themeReady && <Skeleton className='size-full' />}
            </div>
          </PanelWrapper>
        ))}
      </div>
    )
  } else {
    chart = (
      <EmptyState
        bordered
        className='min-h-32 rounded-[min(1.5rem,var(--radius)*2.5)] p-4'
        title={t('No data available')}
      />
    )
  }

  return (
    <div className='space-y-3'>
      <div className='flex flex-wrap items-center gap-2'>
        {!props.sharedFilters && (
          <>
            <Tabs
              value={String(selectedRange)}
              onValueChange={(value) => handleRangeChange(Number(value))}
              className='max-w-full overflow-x-auto overflow-y-hidden'
            >
              <TabsList
                className='rounded-3xl *:rounded-3xl'
                aria-label={t('Time range')}
              >
                {TIME_RANGE_PRESETS.map((preset) => (
                  <TabsTrigger
                    key={preset.days}
                    value={String(preset.days)}
                    className='px-2.5 text-xs'
                  >
                    {t(preset.label)}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>

            <Tabs
              value={timeGranularity}
              onValueChange={(value) =>
                handleGranularityChange(value as TimeGranularity)
              }
              className='max-w-full overflow-x-auto overflow-y-hidden'
            >
              <TabsList
                className='rounded-3xl *:rounded-3xl'
                aria-label={t('Time Granularity')}
              >
                {TIME_GRANULARITY_OPTIONS.map((opt) => (
                  <TabsTrigger
                    key={opt.value}
                    value={opt.value}
                    className='px-2.5 text-xs'
                  >
                    {t(opt.label)}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          </>
        )}
        <Tabs
          value={String(topUserLimit)}
          onValueChange={(value) => handleTopUserLimitChange(Number(value))}
          className='max-w-full overflow-x-auto overflow-y-hidden'
        >
          <TabsList
            className='rounded-3xl *:rounded-3xl'
            aria-label={t('Top Users')}
          >
            <span className='text-muted-foreground px-2 text-xs font-medium whitespace-nowrap'>
              {t('Top Users')}
            </span>
            {TOP_USER_LIMIT_OPTIONS.map((limit) => (
              <TabsTrigger
                key={limit}
                value={String(limit)}
                className='px-2.5 text-xs'
              >
                {t('Top {{count}}', { count: limit })}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>
      {query.isError && (
        <ErrorState
          title={t('Failed to query statistics')}
          description={query.error.message}
          onRetry={() => void query.refetch()}
        />
      )}
      {query.isLoading && (
        <Skeleton
          aria-busy
          className='h-96 w-full rounded-[min(1.5rem,var(--radius)*2.5)]'
        />
      )}
      {query.isSuccess && (
        <>
          <LogStatCards
            scope={t('All users')}
            totals={chartData.totals}
            range={timeRange}
            granularity={timeGranularity}
            metric={metric}
            onMetricChange={setMetric}
          />
          {chart}
          {chartData.rows.length > 0 && (
            <UsageBreakdown
              dimension='user'
              rows={chartData.rows}
              totals={chartData.totals}
              metric={metric}
            />
          )}
        </>
      )}
    </div>
  )
}
