import type { ReactNode } from 'react'

import { isHttpUrl } from '@/lib/content-format'

interface LinkifiedTextProps {
  children: string
}

/** Keep plain text intact while making explicit web URLs navigable. */
export function LinkifiedText(props: LinkifiedTextProps) {
  const parts: ReactNode[] = []
  let offset = 0

  for (const match of props.children.matchAll(
    /https?:\/\/[^\s<>"'，。！？；：、“”‘’（）【】]+/giu
  )) {
    let href = match[0].replace(/[.,!?;:]+$/u, '')
    // Closing punctuation belongs to the sentence unless paired inside the URL.
    while (/[)\]}]$/u.test(href)) {
      const closing = href.slice(-1)
      const opening = '([{'.charAt(')]}'.indexOf(closing))
      if (href.split(closing).length <= href.split(opening).length) break
      href = href.slice(0, -1).replace(/[.,!?;:]+$/u, '')
    }

    if (!isHttpUrl(href)) continue

    parts.push(props.children.slice(offset, match.index))
    parts.push(
      <a
        key={match.index}
        href={href}
        target='_blank'
        rel='noopener noreferrer'
        className='break-all text-inherit no-underline'
      >
        <span>{href}</span>
      </a>
    )
    offset = match.index + href.length
  }

  parts.push(props.children.slice(offset))
  return parts
}
