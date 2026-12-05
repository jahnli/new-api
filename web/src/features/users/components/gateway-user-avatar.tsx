import {
  UserAvatar,
  type UserAvatarProps,
  type UserAvatarProfileField,
} from '@semi-intl/avatar/avatar'
import { Mars, Venus, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { TextTooltip } from '@/components/text-tooltip'
import { useExternalMode } from '@/hooks/use-external-mode'
import { getRoleLabelKey } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

import { USER_ROLE, USER_ROLES } from '../constants'
import type { UserProfile } from '../types'

interface GatewayUserAvatarProps extends Omit<
  UserAvatarProps,
  'user' | 'hoverCard' | 'hoverClassName' | 'renderText'
> {
  user: UserProfile
  hoverCard?: boolean
}

function ProfileIconWithTooltip(props: {
  icon: LucideIcon
  label: string
  className: string
}) {
  const Icon = props.icon

  return (
    <TextTooltip content={props.label}>
      <span
        className='inline-flex shrink-0'
        tabIndex={0}
        aria-label={props.label}
      >
        <Icon size={14} className={props.className} />
      </span>
    </TextTooltip>
  )
}

const ROLE_TOOLTIP_LABELS: Partial<Record<number, string>> = {
  [USER_ROLE.USER]: '普通用户',
  [USER_ROLE.BU_BP]: 'BP',
  [USER_ROLE.ADMIN]: '管理员',
  [USER_ROLE.ROOT]: '超级管理员',
}

export function GatewayUserAvatar(props: GatewayUserAvatarProps) {
  const { t } = useTranslation()
  const externalMode = useExternalMode()
  const { user } = props

  const primaryName = user.display_name || user.username
  const roleConfig = USER_ROLES[user.role as keyof typeof USER_ROLES]
  const hasGender = user.gender === 1 || user.gender === 2
  const GenderIcon = user.gender === 2 ? Venus : Mars
  const genderIconClassName =
    user.gender === 2 ? 'shrink-0 text-pink-500' : 'shrink-0 text-sky-500'
  const RoleIcon = roleConfig?.icon
  const genderLabel = user.gender === 2 ? '女' : '男'
  const roleLabel =
    user.role === USER_ROLE.BU_BP
      ? t(getRoleLabelKey(user.role, externalMode))
      : ROLE_TOOLTIP_LABELS[user.role]
  const isRoot = useAuthStore((s) => s.auth.user?.role) === USER_ROLE.ROOT

  // Only map data and access policy here. semi-intl owns order and empty fields.
  const profileFields: UserAvatarProfileField[] = [
    { key: 'email', label: t('Email'), value: user.email },
    { key: 'department', label: t('Department'), value: user.department_name },
    { key: 'employeeNumber', label: t('Job Number'), value: user.job_number },
    { key: 'jobTitle', label: t('Job Title'), value: user.job_title },
    { key: 'jobLevel', label: t('Job Level'), value: user.job_level },
    { key: 'hireDate', label: t('Join Date'), value: user.join_date },
    {
      key: 'jobDescription',
      label: t('Job Description'),
      value: user.job_description,
    },
    { key: 'remark', label: t('Remark'), value: user.remark },
    {
      key: 'phone',
      label: t('Mobile'),
      value: isRoot ? user.mobile : undefined,
    },
    {
      key: 'birthday',
      label: t('Birthday'),
      value: isRoot ? user.birthday : undefined,
    },
    {
      key: 'ethnicity',
      label: t('Ethnicity'),
      value: isRoot ? user.ethnicity : undefined,
    },
    {
      key: 'hometown',
      label: t('Hometown'),
      value: isRoot ? user.hometown : undefined,
    },
  ]

  return (
    <UserAvatar
      user={{
        name: primaryName,
        userId: user.username,
        avatarUrl: user.avatar_url,
      }}
      size={props.size}
      className={props.className}
      style={props.style}
      nameClassName={props.nameClassName}
      userIdClassName={props.userIdClassName}
      avatarClassName={props.avatarClassName}
      href={props.href}
      target={props.target}
      hoverCard={
        props.hoverCard === false
          ? undefined
          : {
              backgroundUrl: user.background_image,
              avatarUrl: user.avatar_url,
              name: primaryName,
              userId: user.username,
              description: user.description,
              company: user.company,
              badges: [
                hasGender && (
                  <ProfileIconWithTooltip
                    key='gender'
                    icon={GenderIcon}
                    label={genderLabel}
                    className={genderIconClassName}
                  />
                ),
                RoleIcon && roleLabel && (
                  <ProfileIconWithTooltip
                    key='role'
                    icon={RoleIcon}
                    label={roleLabel}
                    className='text-primary shrink-0'
                  />
                ),
              ],
              fields: profileFields,
            }
      }
      hoverClassName='gateway-user-hover-card'
      onHoverOpen={props.onHoverOpen}
      renderText={(text) => (
        <TextTooltip content={text} onlyWhenOverflow>
          <span className='block truncate'>{text}</span>
        </TextTooltip>
      )}
    />
  )
}
