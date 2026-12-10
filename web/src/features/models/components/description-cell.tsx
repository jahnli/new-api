import { LinkifiedText } from '@/components/linkified-text'
import { TextTooltip } from '@/components/text-tooltip'
import { Button } from '@/components/ui/button'

import { useModels } from './models-provider'

type DescriptionCellProps = {
  modelName: string
  description: string
}

export function DescriptionCell({
  modelName,
  description,
}: DescriptionCellProps) {
  const { setOpen, setDescriptionData } = useModels()

  if (!description.trim()) {
    return <span className='text-muted-foreground text-xs'>-</span>
  }

  const handleClick = () => {
    setDescriptionData({ modelName, description })
    setOpen('description')
  }

  return (
    <div className='max-w-[200px] min-w-0'>
      <TextTooltip
        content={
          <span className='min-w-0'>
            <LinkifiedText>{description}</LinkifiedText>
          </span>
        }
        onlyWhenOverflow
      >
        <Button
          variant='link'
          onClick={handleClick}
          className='text-muted-foreground hover:text-foreground block h-auto w-full cursor-pointer overflow-hidden p-0 text-left text-sm text-ellipsis whitespace-nowrap no-underline'
        >
          {description}
        </Button>
      </TextTooltip>
    </div>
  )
}
