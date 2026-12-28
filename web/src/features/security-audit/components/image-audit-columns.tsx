/* eslint-disable react-refresh/only-export-components */
import type { ColumnDef } from '@tanstack/react-table'
import { ImageOff, Star } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { StatusBadge } from '@/components/status-badge'
import { TextTooltip } from '@/components/text-tooltip'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { LogUserCell } from '@/features/usage-logs/components/log-user-cell'
import { ModelBadge } from '@/features/usage-logs/components/model-badge'
import { getUsageLogChannelDisplay } from '@/features/usage-logs/lib/channel-visibility'
import { useDemoMode } from '@/hooks/use-demo-mode'
import { formatQuotaWithCurrency } from '@/lib/currency'
import dayjs from '@/lib/dayjs'
import { maskFormattedCurrencyAmount } from '@/lib/demo-mode'

import type { ImageAuditItem } from '../types'

/** Reuses the image-studio mode wording so audit and studio stay consistent. */
export function imageAuditModeLabelKey(mode: string): string {
  return mode === 'edit' ? 'Image to image' : 'Text to image'
}

export function formatImageAuditCost(
  quota: ImageAuditItem['quota'],
  demoMode: boolean
): string {
  const cost = formatQuotaWithCurrency(quota ?? 0, {
    digitsLarge: 2,
    digitsSmall: 2,
    abbreviate: false,
  })
  return demoMode ? maskFormattedCurrencyAmount(cost) : cost
}

export function ImageAuditUserCell(props: {
  item: ImageAuditItem
  demoMode: boolean
}) {
  return (
    <LogUserCell
      userId={props.item.user_id}
      username={props.item.username}
      displayName={
        props.item.display_name ||
        props.item.username ||
        `#${props.item.user_id}`
      }
      avatarUrl={props.item.avatar_url || undefined}
      demoMode={props.demoMode}
      width='fluid'
      linkToChat={false}
      canFetchUserDetails
      sensitiveVisible
    />
  )
}

function ImageAuditThumbnails(props: {
  item: ImageAuditItem
  onPreview: (item: ImageAuditItem, index: number) => void
}) {
  const { t } = useTranslation()
  const images = props.item.images ?? []
  if (images.length === 0) {
    return (
      <span className='text-muted-foreground flex items-center gap-1.5 text-xs'>
        <ImageOff className='size-3.5' aria-hidden='true' />
        {t('No images')}
      </span>
    )
  }

  const visible = images.slice(0, 3)
  const rest = images.length - visible.length
  return (
    <div className='grid w-full max-w-[156px] grid-cols-3 gap-1.5'>
      {visible.map((image, index) => (
        <button
          key={image.id}
          type='button'
          className='bg-muted/30 hover:ring-primary/50 relative aspect-square w-full min-w-0 overflow-hidden rounded-md border transition hover:ring-2'
          onClick={() => props.onPreview(props.item, index)}
          aria-label={t('Image preview')}
        >
          <img
            src={image.url}
            alt=''
            loading='lazy'
            className='size-full object-cover'
          />
          {index === visible.length - 1 && rest > 0 && (
            <Badge className='pointer-events-none absolute right-0 bottom-0 h-4 rounded-none rounded-tl-sm bg-black/75 px-1 text-[10px] text-white tabular-nums'>
              +{rest}
            </Badge>
          )}
        </button>
      ))}
    </div>
  )
}

export function useImageAuditColumns(
  onPreview: (item: ImageAuditItem, index: number) => void,
  onViewRequestContent: (item: ImageAuditItem) => void
): ColumnDef<ImageAuditItem>[] {
  const { t } = useTranslation()
  const demoMode = useDemoMode()

  return useMemo<ColumnDef<ImageAuditItem>[]>(
    () => [
      {
        id: 'select',
        header: ({ table }) => (
          <Checkbox
            checked={table.getIsAllPageRowsSelected()}
            indeterminate={table.getIsSomePageRowsSelected()}
            onCheckedChange={(value) =>
              table.toggleAllPageRowsSelected(!!value)
            }
            disabled={
              !table.getRowModel().rows.some((row) => row.getCanSelect())
            }
            aria-label={t('Select all')}
          />
        ),
        cell: ({ row }) => (
          <Checkbox
            checked={row.getIsSelected()}
            onCheckedChange={(value) => row.toggleSelected(!!value)}
            disabled={!row.getCanSelect()}
            aria-label={t('Select row')}
          />
        ),
        enableSorting: false,
        enableHiding: false,
        size: 40,
      },
      {
        id: 'created_at',
        header: t('Time'),
        size: 150,
        cell: ({ row }) => (
          <span className='text-sm tabular-nums'>
            {dayjs(row.original.created_at).format('YYYY-MM-DD HH:mm:ss')}
          </span>
        ),
      },
      {
        id: 'identity',
        header: t('User'),
        meta: { mobileTitle: true },
        cell: ({ row }) => (
          <ImageAuditUserCell item={row.original} demoMode={demoMode} />
        ),
      },
      {
        id: 'duration_ms',
        header: t('Duration'),
        size: 65,
        cell: ({ row }) => (
          <span className='text-muted-foreground !font-normal tabular-nums'>
            {row.original.duration_ms > 0
              ? `${(row.original.duration_ms / 1000).toFixed(1)}s`
              : '-'}
          </span>
        ),
      },
      {
        id: 'images',
        header: t('Images'),
        size: 180,
        cell: ({ row }) => (
          <ImageAuditThumbnails item={row.original} onPreview={onPreview} />
        ),
      },
      {
        id: 'prompt',
        header: t('Request content'),
        size: 260,
        cell: ({ row }) => {
          const requestContent = row.original.prompt || '-'
          return (
            <div className='flex items-start gap-1.5'>
              {row.original.favorite && (
                <Star
                  className='mt-0.5 size-3 shrink-0 fill-amber-400 text-amber-400'
                  aria-label={t('Favorite')}
                />
              )}
              <button
                type='button'
                className='text-muted-foreground line-clamp-2 max-w-full min-w-0 cursor-pointer text-left !text-[13px] leading-snug !font-normal break-all whitespace-normal hover:underline disabled:cursor-default disabled:no-underline'
                onClick={() => onViewRequestContent(row.original)}
                disabled={!row.original.prompt}
                aria-label={
                  row.original.prompt ? t('Request Content') : undefined
                }
              >
                {requestContent}
              </button>
            </div>
          )
        },
      },
      {
        id: 'channel_id',
        header: t('Channel'),
        size: 145,
        cell: ({ row }) => {
          const channelId = row.original.channel_id
          if (!channelId) {
            return <span className='text-muted-foreground/60 text-xs'>-</span>
          }
          // This page is super-admin only, so channel details stay unmasked.
          const channelDisplay = getUsageLogChannelDisplay(
            row.original.channel_name,
            channelId,
            true,
            demoMode
          )
          return (
            <Tooltip>
              <TooltipTrigger
                render={<div className='flex max-w-[125px] flex-col gap-0.5' />}
              >
                <StatusBadge
                  label={channelDisplay.id}
                  copyable={!demoMode}
                  copyText={String(channelId)}
                  size='sm'
                  showDot={false}
                  className='text-muted-foreground/70 max-w-full font-mono'
                />
                {channelDisplay.name ? (
                  <span className='text-muted-foreground/70 truncate [font-family:var(--font-body)] !text-xs'>
                    {channelDisplay.name}
                  </span>
                ) : null}
              </TooltipTrigger>
              <TooltipContent>{channelDisplay.tooltip}</TooltipContent>
            </Tooltip>
          )
        },
      },
      {
        id: 'model',
        header: t('Model'),
        size: 170,
        cell: ({ row }) => (
          <ModelBadge
            modelName={row.original.model}
            wrapText
            className='font-normal'
          />
        ),
      },
      {
        id: 'mode',
        header: t('Mode'),
        size: 100,
        cell: ({ row }) => (
          <Badge
            variant='secondary'
            className='h-auto min-h-5 max-w-full font-normal whitespace-normal'
          >
            {t(imageAuditModeLabelKey(row.original.mode))}
          </Badge>
        ),
      },
      {
        id: 'params',
        header: t('Parameters'),
        size: 130,
        cell: ({ row }) => {
          const parts = [
            row.original.size,
            row.original.quality,
            row.original.output_format,
          ].filter(Boolean)
          if (parts.length === 0) {
            return <span className='text-muted-foreground text-xs'>-</span>
          }
          return (
            <TextTooltip content={parts.join(' · ')} onlyWhenOverflow>
              <span className='text-muted-foreground block max-w-full truncate text-xs'>
                {parts.join(' · ')}
              </span>
            </TextTooltip>
          )
        },
      },
      {
        id: 'quota',
        header: t('Cost'),
        size: 60,
        cell: ({ row }) => (
          <span className='border-border/80 bg-muted/60 inline-flex min-h-6 w-fit max-w-full items-center rounded-md border px-1.5 py-1 text-sm leading-none font-normal [overflow-wrap:anywhere] tabular-nums'>
            {formatImageAuditCost(row.original.quota, demoMode)}
          </span>
        ),
      },
    ],
    [demoMode, onPreview, onViewRequestContent, t]
  )
}
