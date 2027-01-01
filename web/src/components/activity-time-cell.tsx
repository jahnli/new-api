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
import { Fragment, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { TextTooltip } from '@/components/text-tooltip'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { toIntlLocale } from '@/i18n/languages'
import { formatTimestampRelative, formatTimestampToDate } from '@/lib/format'
import { cn } from '@/lib/utils'

interface TimestampCellProps {
  timestamp: number
  now?: number
  format?: 'relative' | 'absolute'
  locale?: string
  justNowLabel: string
  /** Use a domain-specific relative label while retaining the exact time tooltip. */
  relativeText?: string
  className?: string
}

export function TimestampCell(props: TimestampCellProps) {
  if (!props.timestamp || props.timestamp === -1) {
    return <span className='text-muted-foreground'>-</span>
  }

  const timestampMs = props.timestamp * 1000
  const absoluteTime = formatTimestampToDate(props.timestamp)
  if (props.format === 'absolute') {
    return (
      <time
        dateTime={new Date(timestampMs).toISOString()}
        className={cn('block whitespace-nowrap tabular-nums', props.className)}
      >
        {absoluteTime}
      </time>
    )
  }

  const now = props.now ?? Date.now()
  const isJustNow = timestampMs <= now && now - timestampMs < 60_000
  const relativeTime =
    props.relativeText ??
    (isJustNow
      ? props.justNowLabel
      : formatTimestampRelative(props.timestamp, 'seconds', props.locale))
  const [relativePrefix, relativeNumber, relativeSuffix] = props.relativeText
    ? [props.relativeText]
    : relativeTime.split(/(\p{Number}+(?:[.,\u00a0\u202f]\p{Number}+)*)/u)

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <time
            dateTime={new Date(timestampMs).toISOString()}
            tabIndex={0}
            className={cn('block truncate', props.className)}
          />
        }
      >
        {relativePrefix}
        {relativeNumber && (
          <span className='tabular-nums'>{relativeNumber}</span>
        )}
        {relativeSuffix}
      </TooltipTrigger>
      <TooltipContent>
        <span className='tabular-nums'>{absoluteTime}</span>
      </TooltipContent>
    </Tooltip>
  )
}

function ActivityTimeLabel(props: { label: string; icon?: ReactNode }) {
  if (!props.icon) {
    return <span className='text-muted-foreground'>{props.label}</span>
  }

  return (
    <TextTooltip content={props.label} delay={0}>
      <span
        tabIndex={0}
        className='text-muted-foreground inline-flex size-4 items-center justify-center'
      >
        {props.icon}
        <span className='sr-only'>{props.label}</span>
      </span>
    </TextTooltip>
  )
}

export function ActivityTimeCell(props: {
  createdAt: number
  lastAt: number
  lastLabel: string
  createdLabelIcon?: ReactNode
  lastLabelIcon?: ReactNode
  lastClassName?: string
  now?: number
  format?: 'relative' | 'absolute'
  layout?: 'rows' | 'columns'
  order?: 'created-first' | 'last-first'
  /**
   * Overrides the text size of both entries. Omit to keep the default `text-xs`.
   *
   * The shared data-table CSS pins `data-table-text="secondary"` elements to
   * `text-xs` through a descendant selector, so a larger size must be passed
   * with the `!` prefix to win that comparison.
   */
  textClassName?: string
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const createdEntry = {
    key: 'created',
    label: t('Created'),
    icon: props.createdLabelIcon,
    timestamp: props.createdAt,
    className: 'text-muted-foreground',
  }
  const lastEntry = {
    key: 'last',
    label: props.lastLabel,
    icon: props.lastLabelIcon,
    timestamp: props.lastAt,
    className: props.lastClassName ?? 'text-muted-foreground',
  }
  const entries =
    props.order === 'last-first'
      ? [lastEntry, createdEntry]
      : [createdEntry, lastEntry]

  return (
    <div
      data-table-text='secondary'
      className={cn(
        'grid min-w-0 gap-y-1 font-normal',
        props.textClassName ?? 'text-xs',
        props.layout === 'columns'
          ? 'grid-flow-col grid-cols-2 grid-rows-[auto_1fr] items-start gap-x-3'
          : 'grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2',
        props.layout !== 'columns' &&
          props.format === 'absolute' &&
          'grid-cols-[auto_minmax(max-content,1fr)]'
      )}
    >
      {entries.map((entry) => (
        <Fragment key={entry.key}>
          <ActivityTimeLabel label={entry.label} icon={entry.icon} />
          <TimestampCell
            timestamp={entry.timestamp}
            now={props.now}
            format={props.format}
            locale={locale}
            justNowLabel={t('Just now')}
            className={cn(
              entry.className,
              props.layout === 'columns' && 'whitespace-normal'
            )}
          />
        </Fragment>
      ))}
    </div>
  )
}
