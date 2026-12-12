import type { ComponentPropsWithRef, CSSProperties } from 'react'

import { cn } from '@/lib/utils'

import styles from '@/styles/fold-text.module.css'

export interface FoldTextProps extends Omit<
  ComponentPropsWithRef<'span'>,
  'children'
> {
  text: string
  textColor?: string
  fontSize?: CSSProperties['fontSize']
  fontWeight?: CSSProperties['fontWeight']
  splitBy?: 'char' | 'word' | 'line'
  hinge?: 'top' | 'bottom' | 'left' | 'right'
  /** Seconds before the first fold starts. */
  delay?: number
  /** Seconds per fold. Zero renders the final text immediately. */
  duration?: number
  /** Seconds between folds, shortened for long headings. */
  stagger?: number
  perspective?: number
  creaseShading?: number
}

const graphemes =
  typeof Intl.Segmenter === 'function' ? new Intl.Segmenter() : null

function splitText(text: string, splitBy: FoldTextProps['splitBy']) {
  if (splitBy === 'line') return text.split(/(\r\n|[\r\n])/)
  if (splitBy === 'word') return text.split(/(\s+)/)
  if (!graphemes) return [...text]
  return [...graphemes.segment(text)].map((part) => part.segment)
}

// One-shot paper entrance inspired by React Bits Fold Text.
export function FoldText({
  text,
  textColor,
  color,
  fontSize,
  fontWeight,
  splitBy = 'char',
  hinge = 'top',
  delay = 0,
  duration = 0.65,
  stagger = 0.045,
  perspective = 700,
  creaseShading = 0.55,
  className,
  style,
  ...props
}: FoldTextProps) {
  const parts = splitText(text, splitBy)
  const count = parts.filter((part) => /\S/.test(part)).length
  // Start the last piece by the time the first one finishes.
  const step = Math.min(
    Math.max(0, stagger),
    Math.max(0, duration) / Math.max(1, count - 1)
  )
  let offset = 0
  let pieceIndex = 0

  return (
    <span
      {...props}
      className={cn('inline-block max-w-full whitespace-pre-wrap', className)}
      style={
        {
          color: textColor ?? color,
          fontSize,
          fontWeight,
          '--fold-count': count,
          '--fold-duration': `${Math.max(0, duration)}s`,
          '--fold-perspective': `${Math.max(120, perspective)}px`,
          '--fold-shading': Math.min(1, Math.max(0, creaseShading)),
          ...style,
        } as CSSProperties
      }
    >
      <span className='sr-only select-none'>{text}</span>
      <span
        aria-hidden='true'
        key={`${splitBy}:${text}`}
        className={styles[hinge]}
      >
        {parts.map((part) => {
          const start = offset
          offset += part.length
          if (!/\S/.test(part)) return part

          const index = pieceIndex++
          const animationDelay =
            duration > 0 ? `${Math.max(0, delay) + index * step}s` : '0s'
          return (
            <span
              key={start}
              className={styles.piece}
              data-fold-piece={part}
              style={{ animationDelay, '--fold-index': index } as CSSProperties}
            >
              {part}
            </span>
          )
        })}
      </span>
    </span>
  )
}
