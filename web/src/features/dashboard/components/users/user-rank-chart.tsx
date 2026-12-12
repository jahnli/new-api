import { UserAvatarInline } from '@semi-intl/avatar/avatar'
import { VChart } from '@visactor/react-vchart'
import type { IChart } from '@visactor/vchart'
import { useRef } from 'react'

import type { UserChartProfile } from '@/features/dashboard/types'
import { VCHART_OPTION } from '@/lib/vchart'

import { renderUserRankTooltip } from './user-rank-tooltip'

export function UserRankChart(props: {
  users: UserChartProfile[]
  spec: Record<string, unknown>
}) {
  const labels = useRef<HTMLDivElement>(null)

  return (
    <div className='relative h-full min-h-0 min-w-0'>
      <div ref={labels} className='absolute left-0 z-10 flex flex-col px-2'>
        {props.users.map((user) => (
          <div key={user.username} className='flex min-h-0 flex-1 items-center'>
            <UserAvatarInline
              size='small'
              user={{
                name: user.display_name || user.username,
                avatarUrl: user.avatar_url,
              }}
            />
          </div>
        ))}
      </div>
      <VChart
        spec={props.spec}
        option={VCHART_OPTION}
        tooltipRender={renderUserRankTooltip}
        onLayoutEnd={({ chart }: { chart: IChart }) => {
          // Match the axis to the plot after VChart measures titles and ticks.
          const region = chart.getAllRegions()[0]
          if (!region || !labels.current) return
          const { x, y } = region.getLayoutStartPoint()
          labels.current.style.top = `${y}px`
          labels.current.style.width = `${x}px`
          labels.current.style.height = `${region.getLayoutRect().height}px`
        }}
      />
    </div>
  )
}
