import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'
import { useSystemConfigStore } from '@/stores/system-config-store'

export function useShowModelMappingDetails(): boolean {
  const isSuperAdmin = useAuthStore(
    (state) => state.auth.user?.role === ROLE.SUPER_ADMIN
  )
  const enabled = useSystemConfigStore(
    (state) => state.config.showModelMappingDetails !== false
  )
  return isSuperAdmin || enabled
}
