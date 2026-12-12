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

import { UserAvatar } from '@semi-intl/avatar/avatar'

import { DEMO_MODE_USERNAME_MASK } from '@/lib/demo-mode'
import { buildFeishuUserChatUrl } from '@/lib/utils'

import type { UserProfile } from '../types'
import { GatewayUserAvatar } from './gateway-user-avatar'

export function UserIdentityCell(props: {
  user: UserProfile
  demoMode: boolean
}) {
  if (props.demoMode) {
    return (
      <UserAvatar
        user={{ name: DEMO_MODE_USERNAME_MASK, userId: '' }}
        width='list'
        size='small'
      />
    )
  }

  return (
    <GatewayUserAvatar
      user={props.user}
      width='list'
      size='small'
      href={buildFeishuUserChatUrl(props.user.open_id)}
      target='_blank'
    />
  )
}
