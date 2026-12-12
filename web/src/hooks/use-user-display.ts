import { useTranslation } from 'react-i18next'

import { getRoleIcon, getRoleLabel } from '@/lib/roles'
import type { AuthUser } from '@/stores/auth-store'

import { useExternalMode } from './use-external-mode'

/**
 * Custom hook to format user display information
 * Centralizes user display logic used across ProfileDropdown and MobileDrawer
 */
export function useUserDisplay(user: AuthUser | null | undefined) {
  const { t } = useTranslation()
  const externalMode = useExternalMode()
  return {
    identity: {
      name: user?.display_name || user?.username || t('User'),
      userId: user?.username ?? '',
      avatarUrl: user?.avatar_url,
    },
    roleLabel: user ? getRoleLabel(user.role, externalMode) : '',
    roleIcon: user ? getRoleIcon(user.role) : undefined,
  }
}
