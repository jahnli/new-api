import type { ComponentProps } from 'react'

import { Input } from '@/components/ui/input'
import { useDemoMode } from '@/hooks/use-demo-mode'
import { DEMO_MODE_MASK } from '@/lib/demo-mode'

export function BillingInput(props: ComponentProps<typeof Input>) {
  const demoMode = useDemoMode()
  if (!demoMode) return <Input {...props} />

  return (
    <Input
      id={props.id}
      aria-label={props['aria-label']}
      aria-describedby={props['aria-describedby']}
      className={props.className}
      value={DEMO_MODE_MASK}
      disabled
    />
  )
}
