import { ShockwaveHalo } from '@semi-intl/avatar/shockwave-halo'
import { useEffect, useState, type ReactNode } from 'react'

export function AppHalo(props: { frame: HTMLElement; children: ReactNode }) {
  const [target, setTarget] = useState<HTMLElement | null>(null)

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return
    const frame = props.frame
    // A filter on a scrolling document would clip long public pages and
    // change the containing block for the fixed navigation bar.
    const updateTarget = () => {
      const viewport = document.documentElement
      const fits =
        frame.offsetWidth === viewport.clientWidth &&
        frame.offsetHeight === viewport.clientHeight &&
        viewport.scrollHeight <= viewport.clientHeight
      setTarget(fits ? frame : null)
    }
    const observer = new ResizeObserver(updateTarget)
    observer.observe(frame)
    window.addEventListener('resize', updateTarget)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', updateTarget)
    }
  }, [props.frame])

  return <ShockwaveHalo target={target}>{props.children}</ShockwaveHalo>
}
