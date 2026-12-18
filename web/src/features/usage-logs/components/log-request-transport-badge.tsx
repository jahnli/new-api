import { useTranslation } from 'react-i18next'

import { TextTooltip } from '@/components/text-tooltip'
import { Badge } from '@/components/ui/badge'
import { toIntlLocale } from '@/i18n/languages'
import { formatBytes } from '@/lib/format'
import { cn } from '@/lib/utils'

import { isWebSocketLog } from '../lib/format'
import type { ProtocolMismatch } from '../lib/request-protocol'
import {
  LogProtocolWarning,
  LogRequestWarning,
  type LogWarningNotice,
} from './log-request-warning'

interface LogRequestTransportBadgeProps {
  requestId: string
  requestPath?: string
  requestSize?: number
  mismatch?: ProtocolMismatch
  notice?: LogWarningNotice
}

export function LogRequestTransportBadge(props: LogRequestTransportBadgeProps) {
  const { t, i18n } = useTranslation()
  const isWebSocket = isWebSocketLog(props.requestId, props.requestPath)

  if (
    !isWebSocket &&
    !props.requestPath &&
    props.requestSize == null &&
    !props.mismatch
  ) {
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
  let transportLabel = isWebSocket ? t('WS') : t('HTTP')
  if (!isWebSocket && !props.requestPath && props.requestSize == null) {
    transportLabel = t('API protocol')
  }
  const transport = props.mismatch ? (
    <LogProtocolWarning
      mismatch={props.mismatch}
      value={transportLabel}
      className={badgeLayout}
      notice={props.notice}
    />
  ) : (
    <TextTooltip content={isWebSocket ? t('WebSocket') : undefined}>
      <Badge
        variant='outline'
        tabIndex={isWebSocket ? 0 : undefined}
        className={transportClassName}
      >
        {transportLabel}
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

  return (
    <span className='inline-flex items-center justify-between gap-1'>
      {transport}
      {sizeVariant === 'outline' ? (
        <TextTooltip content={t('Request Body Size')}>
          <Badge variant='outline' tabIndex={0} className={transportClassName}>
            {size}
          </Badge>
        </TextTooltip>
      ) : (
        <LogRequestWarning
          type='request_body_too_large'
          variant={sizeVariant}
          value={size}
          message={t('Request body too large')}
          notice={
            Number.isSafeInteger(props.requestSize) ? props.notice : undefined
          }
          className={badgeLayout}
        />
      )}
    </span>
  )
}
