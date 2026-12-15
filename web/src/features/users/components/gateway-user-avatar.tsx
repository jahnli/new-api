import {
  UserAvatar,
  UserAvatarInline,
  type UserAvatarProps,
  type UserAvatarProfileRole,
  type UserContact,
} from '@semi-intl/avatar/avatar'
import type { PointerEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { useExternalMode } from '@/hooks/use-external-mode'
import { toIntlLocale } from '@/i18n/languages'
import { useAuthStore } from '@/stores/auth-store'

import { USER_ROLE } from '../constants'
import type { UserProfile } from '../types'

interface GatewayUserAvatarProps extends Pick<
  UserAvatarProps,
  'width' | 'size' | 'href' | 'target' | 'onHoverOpen'
> {
  user: UserProfile
  linkToChat?: boolean
  hoverCard?: boolean
  hoverEntireIdentity?: boolean
}

const profileRoles: Partial<Record<number, UserAvatarProfileRole>> = {
  [USER_ROLE.USER]: 'user',
  [USER_ROLE.BU_BP]: 'bp',
  [USER_ROLE.ADMIN]: 'admin',
  [USER_ROLE.ROOT]: 'root',
}

// The preview anchors to the trigger鈥檚 top-right corner with an 8px gap.
// Offset only that box, keeping the visible identity and its hit area in place.
function positionProfilePreview(event: PointerEvent<HTMLDivElement>): void {
  const trigger = event.currentTarget
  if (
    event.pointerType !== 'mouse' ||
    trigger.hasAttribute('data-popup-open')
  ) {
    return
  }
  const bounds = trigger.firstElementChild?.getBoundingClientRect()
  if (!bounds) return
  trigger.style.setProperty(
    '--preview-x',
    `${event.clientX - bounds.right + 16}px`
  )
  trigger.style.setProperty(
    '--preview-y',
    `${event.clientY - bounds.top - 16}px`
  )
}

function getUserContact(user: UserProfile): UserContact | undefined {
  const corpId = user.dingtalk_corp_id?.trim()
  if (corpId) {
    if (!user.dingding_id?.trim()) return undefined
    return { platform: 'dingtalk', corpId, userId: user.dingding_id }
  }
  if (!user.open_id?.trim()) return undefined
  return { platform: 'feishu', openId: user.open_id }
}

export function GatewayUserAvatar(props: GatewayUserAvatarProps) {
  const { i18n } = useTranslation()
  const externalMode = useExternalMode()
  const user = props.user
  const primaryName = user.display_name || user.username
  const role =
    externalMode && user.role === USER_ROLE.BU_BP
      ? 'sales'
      : profileRoles[user.role]
  const isRoot = useAuthStore((s) => s.auth.user?.role) === USER_ROLE.ROOT

  const contact =
    props.linkToChat && props.href === undefined
      ? getUserContact(user)
      : undefined

  const avatarProps = {
    user: {
      name: primaryName,
      userId: user.username,
      avatarUrl: user.avatar_url,
    },
    size: props.size,
    width: props.width,
    contact,
    href: props.href,
    target: props.target,
  }
  if (props.hoverCard === false) return <UserAvatar {...avatarProps} />

  const cardProps = {
    locale: toIntlLocale(i18n.resolvedLanguage || i18n.language),
    onHoverOpen: props.onHoverOpen,
    profile: {
      backgroundUrl: user.background_image,
      ...avatarProps.user,
      description: user.description,
      company: user.company,
      gender: user.gender,
      roles: role ? [role] : [],
      department: user.department_name,
      jobLevel: user.job_level,
      hireDate: user.join_date,
      email: user.email,
      employeeNumber: user.job_number,
      jobTitle: user.job_title,
      jobDescription: user.job_description,
      remark: user.remark,
      // Access policy remains with the application; presentation belongs to semi-intl.
      phone: isRoot ? user.mobile : undefined,
      birthday: isRoot ? user.birthday : undefined,
      ethnicity: isRoot ? user.ethnicity : undefined,
      hometown: isRoot ? user.hometown : undefined,
    },
  }
  if (!props.hoverEntireIdentity) {
    return <UserAvatar {...avatarProps} {...cardProps} />
  }

  // Only the inline preview lets renderTrigger replace the whole identity.
  return (
    <UserAvatarInline
      user={avatarProps.user}
      {...cardProps}
      preview={{
        side: 'right',
        renderTrigger: () => (
          <div
            className='group/preview pointer-events-none relative top-(--preview-y) left-(--preview-x) w-fit max-w-full min-w-0 outline-none'
            onPointerEnter={positionProfilePreview}
            onPointerMove={positionProfilePreview}
            tabIndex={props.href || contact ? undefined : 0}
          >
            <UserAvatar
              {...avatarProps}
              className='group-focus-visible/preview:ring-ring pointer-events-auto relative right-(--preview-x) bottom-(--preview-y) rounded-sm group-focus-visible/preview:ring-2'
            />
          </div>
        ),
      }}
    />
  )
}
