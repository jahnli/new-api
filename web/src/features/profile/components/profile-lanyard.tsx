import {
  AvatarCard3D,
  type AvatarCard3DRendererProps,
} from '@semi-intl/avatar/avatar-card-3d'
import { lazy, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useExternalMode } from '@/hooks/use-external-mode'
import { getRoleLabelKey } from '@/lib/roles'

import { getDisplayName } from '../lib'
import type { UserProfile } from '../types'

const loadLanyard = () => import('@/components/Lanyard')
const Lanyard = lazy(loadLanyard)

// Preserve the profile page's existing geometry, materials and rope physics.
function ProfileCardRenderer(props: AvatarCard3DRendererProps) {
  return <Lanyard {...props} size={0.72} strapLength={0.12} />
}

export function ProfileLanyard(props: { profile: UserProfile }) {
  const { t } = useTranslation()
  const externalMode = useExternalMode()
  const [unavailable, setUnavailable] = useState(false)

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let active = true
    void loadLanyard().catch(() => {
      if (active) setUnavailable(true)
    })
    return () => {
      active = false
    }
  }, [])

  return (
    <AvatarCard3D
      user={{
        id: props.profile.id,
        name: getDisplayName(props.profile),
        username: props.profile.username,
        avatarUrl: props.profile.avatar_url,
        role: t(getRoleLabelKey(props.profile.role, externalMode)),
      }}
      height={340}
      renderer={ProfileCardRenderer}
      static={unavailable}
      className='gateway-profile-lanyard'
      strapColor='#2979ff'
      cardColor='#f8fafc'
      finish='matte'
      brand='AI GATEWAY'
    />
  )
}
