import { VChart } from '@visactor/react-vchart'
import { BarChart3, PieChart } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { UserRankChart } from '@/features/dashboard/components/users/user-rank-chart'
import { renderUserRankTooltip } from '@/features/dashboard/components/users/user-rank-tooltip'
import { toIntlLocale } from '@/i18n/languages'
import { useChartTheme } from '@/lib/use-chart-theme'
import { VCHART_OPTION } from '@/lib/vchart'

import { createConsumptionTooltip } from '../lib/consumption-tooltip'
import type { UserRankingItem } from '../types'

interface UserConsumptionChartsProps {
  data: UserRankingItem[]
}

function formatCost(value: number): string {
  if (value === 0) return '¥0'
  return `¥${value.toFixed(2)}`
}

export function UserConsumptionCharts(props: UserConsumptionChartsProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const { resolvedTheme, themeReady } = useChartTheme()

  const sortedData = useMemo(
    () => [...props.data].sort((a, b) => b.total_cost - a.total_cost),
    [props.data]
  )

  const totalCost = useMemo(
    () => sortedData.reduce((sum, i) => sum + i.total_cost, 0),
    [sortedData]
  )

  const consumptionTooltip = useMemo(
    () => createConsumptionTooltip(t, locale, formatCost),
    [t, locale]
  )

  const barSpec = useMemo(() => {
    const values = sortedData.map((item) => ({
      ...item,
      name: item.display_name || item.username,
      cost: item.total_cost,
      tokens: item.total_tokens,
    }))

    return {
      type: 'bar' as const,
      data: [{ values }],
      direction: 'horizontal' as const,
      xField: 'cost',
      yField: 'username',
      label: {
        visible: true,
        position: 'outside',
        formatMethod: (value: number) => formatCost(value),
      },
      bar: { style: { cornerRadius: [4, 4, 4, 4] } },
      axes: [
        {
          orient: 'left',
          type: 'band',
          width: 140,
          label: { visible: false },
        },
        {
          orient: 'bottom',
          type: 'linear',
          label: {
            formatMethod: (v: number) => formatCost(v),
          },
        },
      ],
      tooltip: {
        dimension: consumptionTooltip,
        mark: consumptionTooltip,
      },
      animationAppear: {
        duration: 800,
        easing: 'cubicOut',
      },
      theme: resolvedTheme === 'dark' ? 'dark' : 'light',
      background: 'transparent',
    }
  }, [sortedData, resolvedTheme, consumptionTooltip])

  const pieSpec = useMemo(() => {
    const values = sortedData
      .filter((i) => i.total_cost > 0)
      .map((i) => ({
        ...i,
        cost: i.total_cost,
        name: i.display_name || i.username,
        value: i.total_cost,
        tokens: i.total_tokens,
      }))

    return {
      type: 'pie' as const,
      data: [{ values }],
      valueField: 'value',
      categoryField: 'name',
      outerRadius: 0.8,
      innerRadius: 0.5,
      pie: {
        state: {
          hover: {
            outerRadius: 0.88,
            stroke: '#fff',
            lineWidth: 2,
          },
        },
      },
      animationAppear: {
        duration: 800,
        easing: 'cubicOut',
        preset: 'growRadiusIn',
      },
      label: {
        visible: true,
        position: 'outside',
        formatMethod: (_: unknown, d: { name?: string; value?: number }) => {
          const name = d.name ?? ''
          const pct =
            totalCost > 0
              ? `${(((d.value ?? 0) / totalCost) * 100).toFixed(1)}%`
              : ''
          return pct ? `${name} ${pct}` : name
        },
      },
      tooltip: {
        mark: {
          ...consumptionTooltip,
          content: [
            ...consumptionTooltip.content,
            {
              key: () => t('Percentage'),
              value: (d: { value?: number }) => {
                const v = d.value ?? 0
                return totalCost > 0
                  ? `${((v / totalCost) * 100).toFixed(1)}%`
                  : '-'
              },
            },
          ],
        },
      },
      legends: {
        visible: true,
        orient: 'bottom',
        type: 'discrete',
        item: {
          label: {
            style: { fontSize: 11 },
            formatMethod: (label: string) =>
              label.length > 14 ? `${label.slice(0, 14)}…` : label,
          },
        },
        autoPage: true,
      },
      theme: resolvedTheme === 'dark' ? 'dark' : 'light',
      background: 'transparent',
    }
  }, [sortedData, resolvedTheme, totalCost, t, consumptionTooltip])

  if (sortedData.length === 0) {
    return null
  }

  const barHeight = Math.max(200, sortedData.length * 34 + 48)

  return (
    <div className='grid grid-cols-1 md:grid-cols-2'>
      <div className='md:border-r'>
        <div className='flex items-center gap-2 px-5 py-3'>
          <BarChart3 className='text-muted-foreground/60 size-4' />
          <span className='text-sm font-semibold'>
            {t('User Consumption Ranking Top 10')}
          </span>
        </div>
        <div className='p-2' style={{ height: barHeight }}>
          {themeReady && (
            <UserRankChart
              key={`user-bar-${resolvedTheme}`}
              spec={barSpec}
              users={sortedData}
            />
          )}
        </div>
      </div>
      <div>
        <div className='flex items-center gap-2 border-t px-5 py-3 md:border-t-0'>
          <PieChart className='text-muted-foreground/60 size-4' />
          <span className='text-sm font-semibold'>
            {t('User Consumption Share Top 10')}
          </span>
          <span className='text-muted-foreground ml-auto text-sm'>
            {t('Total')}: {formatCost(totalCost)}
          </span>
        </div>
        <div
          className='p-2'
          style={{ height: Math.max(300, sortedData.length * 34) }}
        >
          {themeReady && (
            <VChart
              key={`user-pie-${resolvedTheme}`}
              spec={pieSpec}
              tooltipRender={renderUserRankTooltip}
              option={VCHART_OPTION}
            />
          )}
        </div>
      </div>
    </div>
  )
}
