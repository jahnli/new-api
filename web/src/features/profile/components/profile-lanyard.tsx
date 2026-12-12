import { AvatarCard3D } from '@semi-intl/avatar/avatar-card-3d'
import { useTranslation } from 'react-i18next'

import { useExternalMode } from '@/hooks/use-external-mode'
import { getRoleLabelKey } from '@/lib/roles'

import { getDisplayName } from '../lib'
import type { UserProfile } from '../types'

export function ProfileLanyard(props: { profile: UserProfile }) {
  const { t } = useTranslation()
  const externalMode = useExternalMode()

  return (
    <AvatarCard3D
      user={{
        id: props.profile.id,
        name: getDisplayName(props.profile),
        userId: props.profile.username,
        avatarUrl: props.profile.avatar_url,
        role: t(getRoleLabelKey(props.profile.role, externalMode)),
      }}
      brand='AI GATEWAY'
    />
  )
}
