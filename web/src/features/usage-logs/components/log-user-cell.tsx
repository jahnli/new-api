import { useCallback, useRef, useState } from 'react'

import { TextTooltip } from '@/components/text-tooltip'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { GatewayUserAvatar } from '@/features/users/components/gateway-user-avatar'
import type { UserColumnRow } from '@/features/users/types'
import { useDemoMode } from '@/hooks/use-demo-mode'
import { getDemoModeUsername } from '@/lib/demo-mode'
import { buildFeishuUserChatUrl, cn } from '@/lib/utils'

import { getUserInfo } from '../api'

interface LogUserCellProps {
  userId: number
  username: string
  displayName?: string
  avatarUrl?: string
  openId?: string
  gender?: number
  canFetchUserDetails?: boolean
  sensitiveVisible?: boolean
  className?: string
}

export function LogUserCell(props: LogUserCellProps) {
  // Searches and pagination reuse table rows. Keep loaded profiles scoped to
  // their user so a previous row's identity cannot replace the current one.
  return <LogUserProfileCell key={props.userId} {...props} />
}

function LogUserProfileCell(props: LogUserCellProps) {
  const demoMode = useDemoMode()
  const [userData, setUserData] = useState<UserColumnRow | null>(null)
  const fetchedRef = useRef(false)

  const profileRequest = useRef<{ id: number; promise: Promise<void> } | null>(
    null
  )
  const handleFetchUser = useCallback(() => {
    if (profileRequest.current?.id === props.userId) {
      return profileRequest.current.promise
    }
    if (
      demoMode ||
      !props.canFetchUserDetails ||
      fetchedRef.current ||
      !props.sensitiveVisible
    ) {
      return
    }
    fetchedRef.current = true
    const request = getUserInfo(props.userId).then((response) => {
      if (!response.success || !response.data) return

      const info = response.data
      setUserData({
        id: info.id,
        username: info.username,
        display_name: info.display_name || info.username,
        email: info.email,
        avatar_url: info.avatar_url,
        remark: info.remark,
        quota: info.quota,
        used_quota: info.used_quota,
        sub_quota_used: 0,
        sub_quota_total: 0,
        request_count: info.request_count,
        group: info.group || '',
        status: info.status ?? 1,
        role: info.role ?? 1,
        department_name: info.department_name,
        job_level: info.job_level,
        job_description: info.job_description,
        birthday: info.birthday,
        hometown: info.hometown,
        ethnicity: info.ethnicity,
        join_date: info.join_date,
        job_number: info.job_number,
        job_title: info.job_title,
        description: info.description,
        background_image: info.background_image,
        company: info.company,
        mobile: info.mobile,
        open_id: info.open_id,
        gender: info.gender,
      })
    })
    profileRequest.current = { id: props.userId, promise: request }
    return request
  }, [
    demoMode,
    props.canFetchUserDetails,
    props.sensitiveVisible,
    props.userId,
  ])

  if (!props.username) return null

  const resolvedUsername = userData?.username || props.username
  const primaryName = getDemoModeUsername(
    userData?.display_name || props.displayName || resolvedUsername,
    demoMode
  )

  if (demoMode) {
    return (
      <TextTooltip content={primaryName} onlyWhenOverflow>
        <div className={cn('w-[120px] max-w-full truncate', props.className)}>
          {primaryName}
        </div>
      </TextTooltip>
    )
  }

  if (!props.sensitiveVisible) {
    return (
      <div
        className={cn(
          'flex w-[120px] max-w-full min-w-0 items-center gap-2',
          props.className
        )}
      >
        <Avatar size='sm' className='shrink-0'>
          <AvatarFallback className='bg-muted text-muted-foreground text-xs font-semibold'>
            •
          </AvatarFallback>
        </Avatar>
        <div className='flex min-w-0 flex-1 flex-col gap-1'>
          <div className='max-w-full truncate'>••••</div>
        </div>
      </div>
    )
  }

  const feishuChatUrl = buildFeishuUserChatUrl(
    userData?.open_id ?? props.openId
  )
  const avatarUrl = userData?.avatar_url || props.avatarUrl
  const baseUser: UserColumnRow = userData ?? {
    id: props.userId,
    username: resolvedUsername,
    display_name: props.displayName || resolvedUsername,
    avatar_url: props.avatarUrl,
    quota: 0,
    used_quota: 0,
    sub_quota_used: 0,
    sub_quota_total: 0,
    request_count: 0,
    group: '',
    status: 1,
    role: 1,
    open_id: props.openId,
    gender: props.gender,
  }
  return (
    <GatewayUserAvatar
      user={{
        ...baseUser,
        display_name: primaryName,
        username: resolvedUsername,
        avatar_url: avatarUrl,
      }}
      className={cn('w-[120px]', props.className)}
      size={24}
      href={feishuChatUrl || undefined}
      target='_blank'
      hoverCard={props.canFetchUserDetails === true}
      onHoverOpen={handleFetchUser}
    />
  )
}
