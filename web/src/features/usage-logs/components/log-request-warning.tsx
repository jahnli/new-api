import { TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { TextTooltip } from '@/components/text-tooltip'
import { badgeVariants } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useDemoMode } from '@/hooks/use-demo-mode'
import { ROLE } from '@/lib/roles'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

import type { UsageLog } from '../data/schema'
import type { ProtocolMismatch } from '../lib/request-protocol'
import type { LogOtherData } from '../types'
import { LogRequestNoticeButton } from './dialogs/request-notice-button'

export type LogWarningNotice = { log: UsageLog; other: LogOtherData }

interface LogRequestWarningProps {
  type: 'client_model_mismatch' | 'request_body_too_large' | 'openai_responses'
  value: string
  message: string
  notice?: LogWarningNotice
  variant: 'warning' | 'destructive'
  className: string
}

export function LogRequestWarning(props: LogRequestWarningProps) {
  const { t } = useTranslation()
  const notice = props.notice
  const role = useAuthStore((state) => state.auth.user?.role)
  const demoMode = useDemoMode()
  const canNotify =
    notice &&
    (role ?? ROLE.GUEST) >= ROLE.SUPER_ADMIN &&
    !demoMode &&
    notice.log.user_id > 0 &&
    !!notice.log.request_id?.trim()
  const isClient = props.type === 'client_model_mismatch'
  const renderTrigger = (
    open: () => void,
    disabled: boolean,
    topic?: string
  ) => {
    let label = props.message
    if (topic) {
      const action = `${t('Send notification')} · ${topic}`
      label =
        props.type === 'request_body_too_large'
          ? action
          : `${props.message}\n${action}`
    }
    return (
      <TextTooltip
        content={isClient ? `${props.value}\n${label}` : label}
        contentClassName={
          isClient ? 'max-w-md font-mono text-xs break-all' : undefined
        }
      >
        <Button
          variant='ghost'
          aria-label={`${label} · ${props.value}`}
          aria-haspopup={canNotify ? 'dialog' : undefined}
          disabled={disabled}
          className={cn(
            badgeVariants({ variant: props.variant }),
            props.className,
            'cursor-pointer',
            props.variant === 'warning'
              ? 'hover:bg-warning/20 hover:text-warning'
              : 'hover:bg-destructive/20 hover:text-destructive'
          )}
          onClick={open}
        >
          {props.type !== 'request_body_too_large' && (
            <TriangleAlert aria-hidden='true' />
          )}
          <span className='truncate'>{props.value}</span>
        </Button>
      </TextTooltip>
    )
  }

  if (!canNotify) {
    return renderTrigger(() => toast.warning(props.message), false)
  }
  return (
    <LogRequestNoticeButton
      log={notice.log}
      other={notice.other}
      defaultType={
        props.type === 'request_body_too_large' ? props.type : undefined
      }
      renderTrigger={renderTrigger}
    />
  )
}

export function LogProtocolWarning(props: {
  mismatch: ProtocolMismatch
  value: string
  className: string
  notice?: LogWarningNotice
}) {
  const { t } = useTranslation()
  return (
    <LogRequestWarning
      type='openai_responses'
      variant='warning'
      value={props.value}
      message={t(
        'Protocol mismatch for {{model}}. Use {{expected}} instead of {{current}}.',
        {
          model: props.mismatch.model,
          expected: props.mismatch.expected,
          current: props.mismatch.current,
        }
      )}
      notice={props.notice}
      className={props.className}
    />
  )
}
