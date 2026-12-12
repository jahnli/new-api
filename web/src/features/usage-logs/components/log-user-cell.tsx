import { UserAvatar, type UserAvatarProps } from '@semi-intl/avatar/avatar'
import { useCallback, useEffect, useRef, useState } from 'react'

import { GatewayUserAvatar } from '@/features/users/components/gateway-user-avatar'
import { USER_ROLE } from '@/features/users/constants'
import { useDemoMode } from '@/hooks/use-demo-mode'
import { DEMO_MODE_USERNAME_MASK } from '@/lib/demo-mode'
import { buildFeishuUserChatUrl } from '@/lib/utils'

import { getUserInfo } from '../api'
import type { UserInfo } from '../types'

interface LogUserCellProps extends Pick<UserAvatarProps, 'size' | 'width'> {
  userId: number
  username: string
  displayName?: string
  avatarUrl?: string
  openId?: string
  gender?: number
  hoverEntireIdentity?: boolean
  canFetchUserDetails?: boolean
  sensitiveVisible: boolean
  demoMode?: boolean
  fetchOnMount?: boolean
  linkToChat?: boolean
}

export function LogUserCell(props: LogUserCellProps) {
  const demoMode = useDemoMode() || props.demoMode
  if (!props.username && !props.displayName) return null

  if (demoMode || !props.sensitiveVisible) {
    return (
      <UserAvatar
        user={{ name: demoMode ? DEMO_MODE_USERNAME_MASK : '••••', userId: '' }}
        width={props.width ?? 'log'}
        size={props.size}
      />
    )
  }

  // Pagination can reuse a row. Discard the profile when its owner changes.
  return <LogUserProfileCell key={props.userId} {...props} />
}

function LogUserProfileCell(props: LogUserCellProps) {
  const [profile, setProfile] = useState<UserInfo>()
  const request = useRef<Promise<void> | null>(null)
  const canFetch = props.canFetchUserDetails === true && props.userId > 0
  const loadProfile = useCallback(() => {
    if (!canFetch) return
    request.current ??= getUserInfo(props.userId)
      .then((response) => {
        if (!response.success || response.data?.id !== props.userId) {
          request.current = null
          return
        }
        setProfile(response.data)
      })
      .catch(() => {
        // Keep the row identity available and retry on the next hover.
        request.current = null
      })
    return request.current
  }, [canFetch, props.userId])

  useEffect(() => {
    if (props.fetchOnMount) void loadProfile()
  }, [props.fetchOnMount, loadProfile])

  const info = canFetch ? profile : undefined
  const username = info?.username || props.username
  const openId = info?.open_id ?? props.openId
  return (
    <GatewayUserAvatar
      user={{
        ...info,
        id: props.userId,
        username,
        display_name: info?.display_name || props.displayName || username,
        avatar_url: info?.avatar_url || props.avatarUrl,
        gender: info?.gender ?? props.gender,
        role: info?.role ?? USER_ROLE.USER,
      }}
      width={props.width ?? 'log'}
      size={props.size}
      href={
        props.linkToChat === false ? undefined : buildFeishuUserChatUrl(openId)
      }
      target='_blank'
      hoverCard={canFetch}
      hoverEntireIdentity={props.hoverEntireIdentity}
      onHoverOpen={loadProfile}
    />
  )
}
