import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

import { LogUserCell } from './log-user-cell'

interface LogUserIdentityProps {
  userId: number
  username?: string
  displayName?: string
  avatarUrl?: string
  openId?: string
  gender?: number
  size?: 'sm' | 'default' | 'lg'
  hoverEntireIdentity?: boolean
  canFetchDetails?: boolean
  fetchOnMount?: boolean
  className?: string
  /** Extra log facts rendered beside the identity. */
  children?: ReactNode
}

const avatarSizes = { sm: 'small', default: 'medium', lg: 'large' } as const

export function LogUserIdentity(props: LogUserIdentityProps) {
  return (
    <div
      className={cn(
        'flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1',
        props.size === 'sm' && 'gap-2',
        props.className
      )}
    >
      <LogUserCell
        userId={props.userId}
        username={props.username ?? ''}
        displayName={props.displayName || props.username || `#${props.userId}`}
        avatarUrl={props.avatarUrl}
        openId={props.openId}
        gender={props.gender}
        width='fluid'
        size={props.size && avatarSizes[props.size]}
        hoverEntireIdentity={props.hoverEntireIdentity}
        canFetchUserDetails={props.canFetchDetails !== false}
        fetchOnMount={props.fetchOnMount}
        linkToChat={false}
        sensitiveVisible
      />
      {props.children && (
        <div className='min-w-0 flex-1 space-y-1'>{props.children}</div>
      )}
    </div>
  )
}
