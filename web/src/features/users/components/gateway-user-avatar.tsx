import {
  UserAvatar,
  type UserAvatarProfileRole,
  type UserAvatarProps,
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
  'user' | 'profile' | 'locale' | 'renderText' | 'preview'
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

export function GatewayUserAvatar({
  user,
  hoverCard,
  ...avatarProps
}: GatewayUserAvatarProps) {
  const { i18n } = useTranslation()
  const externalMode = useExternalMode()
  const isRoot = useAuthStore((s) => s.auth.user?.role) === USER_ROLE.ROOT
  const name = user.display_name || user.username
  const role =
    externalMode && user.role === USER_ROLE.BU_BP
      ? 'sales'
      : profileRoles[user.role]
  const identity = { name, userId: user.username, avatarUrl: user.avatar_url }

  return (
    <UserAvatar
      {...avatarProps}
      user={identity}
      locale={toIntlLocale(i18n.resolvedLanguage || i18n.language)}
      profile={
        hoverCard === false
          ? undefined
          : {
              ...identity,
              backgroundUrl: user.background_image,
              description: user.description,
              company: user.company,
              gender: user.gender,
              roles: role ? [role] : undefined,
              department: user.department_name,
              jobLevel: user.job_level,
              hireDate: user.join_date,
              email: user.email,
              employeeNumber: user.job_number,
              jobTitle: user.job_title,
              jobDescription: user.job_description,
              remark: user.remark,
              ...(isRoot && {
                phone: user.mobile,
                birthday: user.birthday,
                ethnicity: user.ethnicity,
                hometown: user.hometown,
              }),
            }
      }
      renderText={(text) => (
        <TextTooltip content={text} onlyWhenOverflow>
          <span className='block truncate'>{text}</span>
        </TextTooltip>
      )}
    />
  )
}
