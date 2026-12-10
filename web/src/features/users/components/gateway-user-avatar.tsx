import {
  UserAvatar,
  type UserAvatarProps,
  type UserAvatarProfileRole,
} from '@semi-intl/avatar/avatar'
import { useTranslation } from 'react-i18next'

import { TextTooltip } from '@/components/text-tooltip'
import { useExternalMode } from '@/hooks/use-external-mode'
import { toIntlLocale } from '@/i18n/languages'
import { useAuthStore } from '@/stores/auth-store'

import { USER_ROLE } from '../constants'
import type { UserProfile } from '../types'

interface GatewayUserAvatarProps extends Omit<
  UserAvatarProps,
  'user' | 'profile' | 'renderText' | 'locale'
> {
  user: UserProfile
  hoverCard?: boolean
}

const profileRoles: Partial<Record<number, UserAvatarProfileRole>> = {
  [USER_ROLE.USER]: 'user',
  [USER_ROLE.BU_BP]: 'bp',
  [USER_ROLE.ADMIN]: 'admin',
  [USER_ROLE.ROOT]: 'root',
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

  return (
    <UserAvatar
      user={{
        name: primaryName,
        userId: user.username,
        avatarUrl: user.avatar_url,
      }}
      locale={toIntlLocale(i18n.resolvedLanguage || i18n.language)}
      size={props.size}
      className={props.className}
      style={props.style}
      nameClassName={props.nameClassName}
      userIdClassName={props.userIdClassName}
      avatarClassName={props.avatarClassName}
      href={props.href}
      target={props.target}
      preview={props.preview}
      profile={
        props.hoverCard === false
          ? undefined
          : {
              backgroundUrl: user.background_image,
              avatarUrl: user.avatar_url,
              name: primaryName,
              userId: user.username,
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
            }
      }
      onHoverOpen={props.onHoverOpen}
      renderText={(text) => (
        <TextTooltip content={text} onlyWhenOverflow>
          <span className='block truncate'>{text}</span>
        </TextTooltip>
      )}
    />
  )
}
