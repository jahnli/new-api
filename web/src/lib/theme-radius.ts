import { useEffect, useState } from 'react'

export function resolveThemeRadiusPx(
  cssVariable = '--radius-md'
): number | undefined {
  if (typeof document === 'undefined' || !document.body) return undefined

  const probe = document.createElement('div')
  probe.style.borderRadius = `var(${cssVariable})`
  probe.style.pointerEvents = 'none'
  probe.style.position = 'absolute'
  probe.style.visibility = 'hidden'

  document.body.appendChild(probe)
  const resolvedRadius = getComputedStyle(probe).borderTopLeftRadius
  probe.remove()

  const parsedRadius = Number.parseFloat(resolvedRadius)
  return Number.isFinite(parsedRadius) ? parsedRadius : undefined
}

export function useThemeRadiusPx(
  cssVariable = '--radius-md'
): number | undefined {
  const [radius, setRadius] = useState<number | undefined>()

  useEffect(() => {
    const update = () => setRadius(resolveThemeRadiusPx(cssVariable))
    update()

    // The theme provider applies preferences after its children's effects.
    const observer = new MutationObserver(update)
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ['data-theme-preset', 'data-theme-radius'],
    })
    return () => observer.disconnect()
  }, [cssVariable])

  return radius
}
