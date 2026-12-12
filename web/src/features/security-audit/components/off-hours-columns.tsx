/* eslint-disable react-refresh/only-export-components */
import type { ColumnDef, Row } from '@tanstack/react-table'
import {
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Eye,
  Globe,
} from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { BadgeListCell } from '@/components/data-table/core/badge-list-cell'
import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import { LogUserCell } from '@/features/usage-logs/components/log-user-cell'
import { ModelBadge } from '@/features/usage-logs/components/model-badge'
import { useDemoMode } from '@/hooks/use-demo-mode'
import { formatQuotaWithCurrency } from '@/lib/currency'
import dayjs from '@/lib/dayjs'

import type { AuditRow, OffHoursDetailTarget } from '../types'

function formatClock(timestamp: number): string {
  return dayjs.unix(timestamp).format('HH:mm:ss')
}

function renderModelBadges(models: string[]) {
  return (
    <BadgeListCell
      max={2}
      items={models.slice(0, 2).map((model) => (
        <ModelBadge
          key={model}
          modelName={model}
          wrapText
          className='font-normal'
        />
      ))}
    />
  )
}

function renderIpBadges(ipAddresses: string[]) {
  return (
    <BadgeListCell
      items={ipAddresses.map((ipAddress) => (
        <StatusBadge
          key={ipAddress}
          label={ipAddress}
          icon={Globe}
          copyText={ipAddress}
          showTooltip={false}
          size='sm'
          showDot={false}
          className='border-border/60 bg-muted/30 text-foreground h-6 max-w-full gap-1.5 overflow-hidden rounded-md border px-2 py-0.5 font-mono'
        />
      ))}
    />
  )
}

export function OffHoursIdentityCell(props: {
  row: Row<AuditRow>
  demoMode: boolean
}) {
  const { t } = useTranslation()
  const audit = props.row.original

  if (audit.kind !== 'user') {
    return (
      <div className='flex items-center gap-2 pl-8'>
        <CalendarDays className='text-muted-foreground size-3.5 shrink-0' />
        <span className='tabular-nums'>{audit.day?.date}</span>
      </div>
    )
  }

  const hasMultipleDays = (audit.user.day_rows?.length ?? 0) > 1

  return (
    <div className='flex w-full min-w-0 items-center gap-1.5'>
      <div className='flex size-6 shrink-0 items-center justify-center'>
        {hasMultipleDays ? (
          <Button
            variant='ghost'
            size='sm'
            className='size-6 p-0'
            onClick={props.row.getToggleExpandedHandler()}
            aria-label={props.row.getIsExpanded() ? t('Collapse') : t('Expand')}
            aria-expanded={props.row.getIsExpanded()}
          >
            {props.row.getIsExpanded() ? (
              <ChevronDown className='h-4 w-4' />
            ) : (
              <ChevronRight className='h-4 w-4' />
            )}
          </Button>
        ) : null}
      </div>
      <div className='min-w-0 flex-1'>
        <LogUserCell
          userId={audit.user.user_id}
          username={audit.user.username}
          displayName={audit.user.display_name}
          avatarUrl={audit.user.avatar_url || undefined}
          demoMode={props.demoMode}
          width='fluid'
          linkToChat={false}
          canFetchUserDetails
          sensitiveVisible
        />
      </div>
      <StatusBadge
        label={`${audit.user.days} ${t('days')}`}
        variant='red'
        size='sm'
        copyable={false}
        className='border-destructive/30 bg-destructive/10 ml-auto h-5 shrink-0 rounded-md border px-1.5 !text-[11px] [&_span]:!text-[11px]'
      />
    </div>
  )
}

export function useOffHoursColumns(
  onViewDetail: (target: OffHoursDetailTarget) => void
): ColumnDef<AuditRow>[] {
  const { t } = useTranslation()
  const demoMode = useDemoMode()

  return useMemo<ColumnDef<AuditRow>[]>(
    () => [
      {
        id: 'identity',
        header: t('User'),
        meta: { mobileTitle: true },
        size: 180,
        cell: ({ row }) => (
          <OffHoursIdentityCell row={row} demoMode={demoMode} />
        ),
      },
      {
        id: 'time_range',
        header: t('Time Range'),
        size: 150,
        cell: ({ row }) => {
          const audit = row.original
          const singleDay =
            audit.kind === 'user' && audit.user.day_rows?.length === 1
              ? audit.user.day_rows[0]
              : undefined
          const displayedDay = audit.kind === 'day' ? audit.day : singleDay
          if (!displayedDay) {
            return <span className='text-muted-foreground text-xs'>-</span>
          }
          return (
            <div className='flex flex-col gap-0.5 text-sm tabular-nums'>
              {singleDay ? (
                <span className='text-muted-foreground text-xs'>
                  {displayedDay.date}
                </span>
              ) : null}
              <span>
                {formatClock(displayedDay.start_time)} ~{' '}
                {formatClock(displayedDay.end_time)}
              </span>
            </div>
          )
        },
      },
      {
        id: 'count',
        header: t('Requests'),
        size: 90,
        cell: ({ row }) => {
          const audit = row.original
          const count =
            audit.kind === 'day' ? (audit.day?.count ?? 0) : audit.user.count
          return (
            <span className='text-sm font-medium tabular-nums'>
              {count.toLocaleString()}
            </span>
          )
        },
      },
      {
        id: 'quota',
        header: t('Cost'),
        size: 110,
        cell: ({ row }) => {
          const audit = row.original
          const quota =
            audit.kind === 'day' ? (audit.day?.quota ?? 0) : audit.user.quota
          return (
            <span className='border-border/80 bg-muted/60 inline-flex min-h-6 w-fit max-w-full items-center rounded-md border px-1.5 py-1 text-sm leading-none font-normal [overflow-wrap:anywhere] tabular-nums'>
              {formatQuotaWithCurrency(quota, {
                digitsLarge: 2,
                digitsSmall: 2,
                abbreviate: false,
              })}
            </span>
          )
        },
      },
      {
        id: 'models',
        header: t('Models'),
        size: 250,
        cell: ({ row }) => {
          const audit = row.original
          const models =
            audit.kind === 'day' ? (audit.day?.models ?? []) : audit.user.models
          return renderModelBadges(models)
        },
      },
      {
        id: 'ips',
        header: t('IP Addresses'),
        size: 160,
        cell: ({ row }) => {
          const audit = row.original
          const ips =
            audit.kind === 'day' ? (audit.day?.ips ?? []) : audit.user.ips
          return renderIpBadges(ips)
        },
      },
      {
        id: 'actions',
        header: '',
        size: 80,
        cell: ({ row }) => {
          const audit = row.original
          const singleDay =
            audit.kind === 'user' && audit.user.day_rows?.length === 1
              ? audit.user.day_rows[0]
              : undefined
          const displayedDay = audit.kind === 'day' ? audit.day : singleDay
          if (!displayedDay) return null
          return (
            <Button
              variant='ghost'
              size='sm'
              className='h-auto min-h-7 max-w-full flex-wrap gap-1 px-1 py-1 text-xs whitespace-normal'
              onClick={() =>
                onViewDetail({
                  userId: audit.user.user_id,
                  username: audit.user.username,
                  displayName: audit.user.display_name || audit.user.username,
                  avatarUrl: audit.user.avatar_url || undefined,
                  date: displayedDay.date,
                  windowStart: displayedDay.window_start,
                  windowEnd: displayedDay.window_end,
                  requestStart: displayedDay.start_time,
                  requestEnd: displayedDay.end_time,
                  requestCount: displayedDay.count,
                })
              }
            >
              <Eye className='size-3.5' />
              {t('Logs')}
            </Button>
          )
        },
      },
    ],
    [demoMode, onViewDetail, t]
  )
}
