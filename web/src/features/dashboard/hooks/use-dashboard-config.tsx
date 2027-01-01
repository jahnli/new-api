import { useQuery } from '@tanstack/react-query'
import {
  Coins,
  DollarSign,
  Download,
  Hash,
  Layers,
  Percent,
  Upload,
  type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { IconBadgeTone } from '@/components/ui/icon-badge'
import { getDashboardPerfMetricsSummary } from '@/features/performance-metrics/api'
import { requireServerSuccess } from '@/lib/server-error-message'

import type { AnalyticsMetric } from '../types'

export function useUsageMetrics(): Record<
  AnalyticsMetric,
  {
    title: string
    icon: LucideIcon
    tone: IconBadgeTone
  }
> {
  const { t } = useTranslation()
  return {
    quota: { title: t('Total consumed'), icon: Coins, tone: 'success' },
    requests: { title: t('Requests'), icon: Hash, tone: 'info' },
    tokens: { title: t('Tokens'), icon: Layers, tone: 'chart-4' },
    cacheRead: { title: t('Cache Read'), icon: Download, tone: 'chart-3' },
    cacheWrite: { title: t('Cache Write'), icon: Upload, tone: 'chart-5' },
    cacheRate: { title: t('Cache rate'), icon: Percent, tone: 'info' },
  }
}

const PERFORMANCE_WINDOW_HOURS = 24
const TOP_MODEL_LIMIT = 6

export function useDashboardPerformance() {
  const query = useQuery({
    queryKey: ['dashboard-perf-metrics-summary', PERFORMANCE_WINDOW_HOURS],
    queryFn: async () =>
      requireServerSuccess(
        await getDashboardPerfMetricsSummary(PERFORMANCE_WINDOW_HOURS)
      ),
    staleTime: 60_000,
    retry: false,
  })
  return {
    query,
    summary: query.data?.data.summary,
    topModels: query.data?.data.models?.slice(0, TOP_MODEL_LIMIT) ?? [],
  }
}

export function useSummaryCardsConfig(totals: {
  tokenCountDisplay: string
  costDisplay: string
  unitPriceDisplay: string
  requestCountDisplay: string
}) {
  const { t } = useTranslation()

  return [
    {
      key: 'tokens',
      title: t('Total Tokens'),
      value: totals.tokenCountDisplay,
      description: t('Statistical tokens'),
      icon: Layers,
      iconTone: 'chart-4',
    },
    {
      key: 'quota',
      title: t('Cost'),
      value: totals.costDisplay,
      description: t('Statistical quota'),
      icon: Coins,
      iconTone: 'success',
    },
    {
      key: 'avgPrice',
      title: t('Unit Price'),
      value: totals.unitPriceDisplay,
      description: t('Unit price per 100M tokens'),
      icon: DollarSign,
      iconTone: 'warning',
    },
    {
      key: 'count',
      title: t('Total Requests'),
      value: totals.requestCountDisplay,
      description: t('Statistical count'),
      icon: Hash,
      iconTone: 'info',
    },
  ] as const
}
