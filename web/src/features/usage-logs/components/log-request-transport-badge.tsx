import { useTranslation } from 'react-i18next'

import { TextTooltip } from '@/components/text-tooltip'
import { Badge } from '@/components/ui/badge'
import { toIntlLocale } from '@/i18n/languages'
import { formatBytes } from '@/lib/format'
import { cn } from '@/lib/utils'

interface LogRequestTransportBadgeProps {
  requestId: string
  requestPath?: string
  requestSize?: number
}

export function LogRequestTransportBadge(props: LogRequestTransportBadgeProps) {
  const { t, i18n } = useTranslation()
  // Responses messages get a WebSocket-specific request ID. Realtime uses
  // the original handshake request ID, so identify it by its WebSocket route.
  const isWebSocket =
    /-ws-\d+$/.test(props.requestId) || props.requestPath === '/v1/realtime'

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
  return (
    <span className='inline-flex items-center gap-1'>
      {transport}
      <TextTooltip content={t('Request Body Size')}>
        <Badge
          variant={sizeVariant}
          tabIndex={0}
          className={
            sizeVariant === 'outline' ? transportClassName : badgeLayout
          }
        >
          {formatBytes(props.requestSize, locale)}
        </Badge>
      </TextTooltip>
    </span>
  )
}
