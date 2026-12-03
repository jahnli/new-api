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

import { LongText } from '@/components/long-text'
import { getDemoModeUsername } from '@/lib/demo-mode'
import { buildFeishuUserChatUrl } from '@/lib/utils'

import type { UserProfile } from '../types'
import { GatewayUserAvatar } from './gateway-user-avatar'

export function UserIdentityCell(props: {
  user: UserProfile
  demoMode: boolean
  usernameClassName?: string
}) {
  const user = props.user
  const username = user.username
  const displayName = user.display_name
  const primaryName = getDemoModeUsername(
    displayName || username,
    props.demoMode
  )

  if (props.demoMode) {
    return <LongText className='w-[130px] font-normal'>{primaryName}</LongText>
  }

  const feishuChatUrl = buildFeishuUserChatUrl(user.open_id)
  return (
    <GatewayUserAvatar
      user={user}
      className='w-[130px]'
      size={24}
      href={feishuChatUrl || undefined}
      target='_blank'
      userIdClassName={props.usernameClassName}
    />
  )
}
