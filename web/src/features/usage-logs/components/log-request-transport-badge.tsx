import { useTranslation } from 'react-i18next'

import { TextTooltip } from '@/components/text-tooltip'
import { Badge, badgeVariants } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { toIntlLocale } from '@/i18n/languages'
import { formatBytes } from '@/lib/format'
import { cn } from '@/lib/utils'

import type { UsageLog } from '../data/schema'
import { isWebSocketLog } from '../lib/format'
import type { LogOtherData } from '../types'
import { LogRequestNoticeButton } from './dialogs/request-notice-button'

interface LogRequestTransportBadgeProps {
  requestId: string
  requestPath?: string
  requestSize?: number
  notice?: { log: UsageLog; other: LogOtherData }
}

export function LogRequestTransportBadge(props: LogRequestTransportBadgeProps) {
  const { t, i18n } = useTranslation()
  const isWebSocket = isWebSocketLog(props.requestId, props.requestPath)

  if (!isWebSocket && !props.requestPath && props.requestSize == null) {
    return null
  }

  const badgeLayout =
    'h-4 rounded-md px-1.5 py-0 text-[11px]! leading-none tabular-nums'
  const transportClassName = cn(
    badgeLayout,
    isWebSocket
      ? 'border-info/15 bg-info/5 text-info/85'
      : 'border-border/50 bg-muted/30 text-muted-foreground/85'
  )
  const transport = (
    <TextTooltip content={isWebSocket ? t('WebSocket') : undefined}>
      <Badge
        variant='outline'
        tabIndex={isWebSocket ? 0 : undefined}
        className={transportClassName}
      >
        {isWebSocket ? t('WS') : t('HTTP')}
      </Badge>
    </TextTooltip>
  )
  if (isWebSocket || props.requestSize == null) return transport

  let sizeVariant: 'outline' | 'warning' | 'destructive' = 'outline'
  if (props.requestSize >= 10_000_000) {
    sizeVariant = 'destructive'
  } else if (props.requestSize >= 3_000_000) {
    sizeVariant = 'warning'
  }

  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const size = formatBytes(props.requestSize, locale)
  const notice = props.notice
  if (
    sizeVariant !== 'outline' &&
    notice &&
    notice.log.user_id > 0 &&
    notice.log.request_id?.trim() &&
    Number.isSafeInteger(props.requestSize)
  ) {
    const label = `${t('Send notification')} · ${t('Request body too large')}`
    return (
      <span className='inline-flex items-center justify-between gap-1'>
        {transport}
        <LogRequestNoticeButton
          log={notice.log}
          other={notice.other}
          defaultType='request_body_too_large'
          renderTrigger={(open, disabled) => (
            <TextTooltip content={label}>
              <Button
                variant='ghost'
                aria-label={`${label} · ${size}`}
                aria-haspopup='dialog'
                disabled={disabled}
                className={cn(
                  badgeVariants({ variant: sizeVariant }),
                  badgeLayout,
                  'cursor-pointer',
                  sizeVariant === 'warning'
                    ? 'hover:bg-warning/20 hover:text-warning'
                    : 'hover:bg-destructive/20 hover:text-destructive'
                )}
                onClick={open}
              >
                {size}
              </Button>
            </TextTooltip>
          )}
        />
      </span>
    )
  }

  return (
    <span className='inline-flex items-center justify-between gap-1'>
      {transport}
      <TextTooltip content={t('Request Body Size')}>
        <Badge
          variant={sizeVariant}
          tabIndex={0}
          className={
            sizeVariant === 'outline' ? transportClassName : badgeLayout
          }
        >
          {size}
        </Badge>
      </TextTooltip>
    </span>
  )
}
