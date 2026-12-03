import {
  AvatarImage,
  UserHoverCard,
  UserProfileFields,
} from '@semi-intl/avatar/avatar'
import { Mars, Venus, type LucideIcon } from 'lucide-react'
import * as React from 'react'
import { useTranslation } from 'react-i18next'

import { TextTooltip } from '@/components/text-tooltip'
import { useExternalMode } from '@/hooks/use-external-mode'
import { getRoleLabelKey } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

import { USER_ROLE, USER_ROLES } from '../constants'
import type { UserProfile } from '../types'

interface UserProfileHoverCardProps {
  user: UserProfile
  children: React.ReactNode
}

interface ProfileFieldEntry {
  label: string
  value?: string | null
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

const DEFAULT_BANNER =
  'linear-gradient(135deg, rgb(0, 90, 210) 0%, rgb(160, 210, 255) 100%)'

const ROLE_TOOLTIP_LABELS: Partial<Record<number, string>> = {
  [USER_ROLE.USER]: '普通用户',
  [USER_ROLE.BU_BP]: 'BP',
  [USER_ROLE.ADMIN]: '管理员',
  [USER_ROLE.ROOT]: '超级管理员',
}

export function UserProfileHoverCard(props: UserProfileHoverCardProps) {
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

  const bannerStyle: React.CSSProperties = user.background_image
    ? {
        backgroundImage: `url(${user.background_image})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }
    : { background: DEFAULT_BANNER }

  const rootOnlyFields: ProfileFieldEntry[] = isRoot
    ? [
        { label: t('Mobile'), value: user.mobile },
        {
          label: t('Birthday'),
          value: user.birthday,
        },
        {
          label: t('Ethnicity'),
          value: user.ethnicity,
        },
        {
          label: t('Hometown'),
          value: user.hometown,
        },
      ]
    : []

  const visibleProfileFields: ProfileFieldEntry[] = [
    { label: t('Department'), value: user.department_name },
    {
      label: t('Job Level'),
      value: user.job_level,
    },
    { label: t('Join Date'), value: user.join_date },
    { label: t('Email'), value: user.email },
    { label: t('Job Number'), value: user.job_number },
    { label: t('Job Title'), value: user.job_title },
    {
      label: t('Job Description'),
      value: user.job_description,
    },
    ...rootOnlyFields,
  ].filter((field) => Boolean(field.value))

  // Retain gateway-specific role/gender icons and permission-filtered fields.
  const content = (
    <>
      {/* Banner */}
      <div className='h-28 rounded-t-lg' style={bannerStyle} />

      {/* Avatar + Name */}
      <div className='relative px-5 pt-0 pb-3'>
        <div className='-mt-8'>
          <AvatarImage
            name={primaryName}
            src={user.avatar_url}
            size={64}
            className='ring-background text-base font-semibold ring-[3px]'
          />
        </div>
        <div className='mt-2 flex items-start justify-between gap-2'>
          <div className='min-w-0 flex-1'>
            <div className='flex items-center gap-1.5'>
              <span className='truncate text-base font-semibold'>
                {primaryName}
              </span>
              {hasGender && (
                <ProfileIconWithTooltip
                  icon={GenderIcon}
                  label={genderLabel}
                  className={genderIconClassName}
                />
              )}
              {RoleIcon && roleLabel && (
                <ProfileIconWithTooltip
                  icon={RoleIcon}
                  label={roleLabel}
                  className='text-primary shrink-0'
                />
              )}
            </div>
            {user.display_name && user.display_name !== user.username && (
              <div className='text-muted-foreground mt-0.5 truncate text-xs'>
                @{user.username}
              </div>
            )}
            {user.description && (
              <div className='text-muted-foreground mt-1 truncate text-xs'>
                {user.description}
              </div>
            )}
          </div>
          {user.company && (
            <div className='text-muted-foreground mt-0.5 shrink-0 text-right text-xs'>
              {user.company}
            </div>
          )}
        </div>
      </div>

      {/* Divider and Fields */}
      <UserProfileFields
        fields={visibleProfileFields}
        className='[&_dd]:text-sm'
      />
    </>
  )
  // Native links keep their new-tab behavior; non-interactive avatars gain focus.
  const trigger =
    React.isValidElement(props.children) &&
    (props.children.type === 'a' || props.children.type === 'button') ? (
      props.children
    ) : (
      <span
        className='focus-visible:ring-ring inline-flex shrink-0 cursor-pointer rounded-full focus-visible:ring-2 focus-visible:outline-none'
        tabIndex={0}
      >
        {props.children}
      </span>
    )

  return (
    <UserHoverCard
      user={{
        name: primaryName,
        username: user.username,
        avatarUrl: user.avatar_url,
      }}
      side='right'
      delay={100}
      className='gateway-user-hover-card'
      renderContent={() => content}
    >
      {trigger}
    </UserHoverCard>
  )
}
