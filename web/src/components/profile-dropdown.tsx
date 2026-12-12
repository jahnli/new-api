/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { UserAvatar, UserAvatarInline } from '@semi-intl/avatar/avatar'
import { useNavigate } from '@tanstack/react-router'
import { LogOut, Settings, ShieldCheck, User, Wallet } from 'lucide-react'
import { useCallback, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { SignOutDialog } from '@/components/sign-out-dialog'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import useDialogState from '@/hooks/use-dialog'
import { useIsSidebarModuleVisible } from '@/hooks/use-sidebar-config'
import { useUserDisplay } from '@/hooks/use-user-display'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

export function ProfileDropdown() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [signOutOpen, setSignOutOpen] = useDialogState()
  const [menuOpen, setMenuOpen] = useState(false)
  const closeTimerRef = useRef<ReturnType<typeof setTimeout>>(null)

  const handleMouseEnter = useCallback(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
    setMenuOpen(true)
  }, [])

  const handleMouseLeave = useCallback(() => {
    closeTimerRef.current = setTimeout(() => setMenuOpen(false), 150)
  }, [])
  const user = useAuthStore((state) => state.auth.user)
  const { identity, roleLabel, roleIcon } = useUserDisplay(user)
  const isSuperAdmin = user?.role === ROLE.SUPER_ADMIN
  const isWalletVisible = useIsSidebarModuleVisible('/wallet')
  const isSecurityVisible = useIsSidebarModuleVisible('/security')

  return (
    <>
      <div onMouseEnter={handleMouseEnter} onMouseLeave={handleMouseLeave}>
        <DropdownMenu modal={false} open={menuOpen} onOpenChange={setMenuOpen}>
          <DropdownMenuTrigger
            render={
              <Button
                variant='ghost'
                className='max-w-7 p-0 sm:max-w-36 sm:pe-1'
              />
            }
          >
            <UserAvatarInline user={identity} size='small' />
          </DropdownMenuTrigger>
          <DropdownMenuContent align='end' sideOffset={8} className='w-56'>
            <div
              onMouseEnter={handleMouseEnter}
              onMouseLeave={handleMouseLeave}
            >
              <div className='grid min-w-0 gap-1 p-1.5'>
                <UserAvatar user={identity} />
                <span className='text-muted-foreground text-xs'>
                  {roleIcon} {roleLabel}
                </span>
              </div>

              <DropdownMenuSeparator />

              <DropdownMenuItem onClick={() => navigate({ to: '/profile' })}>
                <User className='size-4' />
                {t('Profile')}
              </DropdownMenuItem>

              {isSecurityVisible && (
                <DropdownMenuItem onClick={() => navigate({ to: '/security' })}>
                  <ShieldCheck className='size-4' />
                  {t('Security & Access')}
                </DropdownMenuItem>
              )}

              {isWalletVisible && (
                <DropdownMenuItem onClick={() => navigate({ to: '/wallet' })}>
                  <Wallet className='size-4' />
                  {t('Wallet')}
                </DropdownMenuItem>
              )}

              {isSuperAdmin && (
                <DropdownMenuItem
                  onClick={() =>
                    navigate({
                      to: '/system-settings/site/$section',
                      params: { section: 'system-info' },
                    })
                  }
                >
                  <Settings className='size-4' />
                  {t('System Settings')}
                </DropdownMenuItem>
              )}

              <DropdownMenuSeparator />

              <DropdownMenuItem
                variant='destructive'
                onClick={() => setSignOutOpen(true)}
              >
                <LogOut className='size-4' />
                {t('Sign out')}
              </DropdownMenuItem>
            </div>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <SignOutDialog open={!!signOutOpen} onOpenChange={setSignOutOpen} />
    </>
  )
}
