import { UserAvatarInline } from '@semi-intl/avatar/avatar'
import type { ITooltipActual } from '@visactor/vchart'

import { Card, CardContent } from '@/components/ui/card'

export function renderUserRankTooltip(
  _element: HTMLElement,
  tooltip: ITooltipActual
) {
  const datum: Record<string, unknown> | undefined =
    tooltip.content?.find((line) => line.datum)?.datum ?? tooltip.title?.datum
  const name = String(datum?.displayName || datum?.User || datum?.name || '')
  if (!name) return null

  return (
    <Card size='sm'>
      <CardContent className='grid gap-1'>
        <UserAvatarInline
          size='small'
          user={{ name, avatarUrl: String(datum?.avatarUrl || '') }}
        />
        {tooltip.content?.map((line) => (
          <div key={line.key} className='flex justify-between gap-4'>
            <span>{line.key}</span>
            <span>{String(line.value ?? '')}</span>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

export function renderUserTrendTooltip(
  _element: HTMLElement,
  tooltip: ITooltipActual
) {
  return (
    <Card size='sm'>
      <CardContent className='grid gap-1'>
        {tooltip.title?.value && <span>{String(tooltip.title.value)}</span>}
        {tooltip.content?.map((line) => {
          const datum: Record<string, unknown> | undefined = line.datum
          return (
            <div
              key={String(datum?.username ?? line.key)}
              className='flex items-center justify-between gap-4'
            >
              {datum?.User ? (
                <UserAvatarInline
                  size='small'
                  user={{
                    name: String(datum.displayName || datum.User),
                    avatarUrl: String(datum.avatarUrl || ''),
                  }}
                />
              ) : (
                <span>{line.key}</span>
              )}
              <span>{String(line.value ?? '')}</span>
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}
