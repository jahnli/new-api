import { useTranslation } from 'react-i18next'

import { TextTooltip } from '@/components/text-tooltip'
import { cn } from '@/lib/utils'

import { getMismatchedClient } from '../lib/request-protocol'
import { LogRequestWarning, type LogWarningNotice } from './log-request-warning'

interface LogClientNameProps {
  client?: string
  modelName?: string
  notice?: LogWarningNotice
  mobile?: boolean
}

export function LogClientName(props: LogClientNameProps) {
  const { t } = useTranslation()
  const client = props.client
  const mismatch = getMismatchedClient(client, props.modelName)
  if (client && mismatch) {
    return (
      <LogRequestWarning
        type='client_model_mismatch'
        variant='warning'
        value={client}
        message={t('{{client}} does not match {{model}}', {
          client: mismatch,
          model: props.modelName,
        })}
        notice={props.notice}
        className={cn(
          'max-w-full min-w-0 justify-start rounded-md px-1.5 py-0 font-mono font-normal',
          props.mobile && 'min-h-8'
        )}
      />
    )
  }

  if (props.mobile) return null
  if (!client) {
    return <span className='text-muted-foreground/40 !font-normal'>—</span>
  }
  return (
    <TextTooltip
      content={client}
      onlyWhenOverflow
      contentClassName='max-w-md font-mono text-xs break-all'
    >
      <span className='text-muted-foreground/85 block truncate font-mono text-xs !font-normal'>
        {client}
      </span>
    </TextTooltip>
  )
}
