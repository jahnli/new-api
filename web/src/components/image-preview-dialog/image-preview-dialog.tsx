import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Pencil,
  RefreshCw,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react'
import { useTranslation } from 'react-i18next'

import { TextTooltip } from '@/components/text-tooltip'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'

export type ImagePreviewItem = {
  id: string
  src: string
  alt: string
  description?: string
  onCopy: () => void | Promise<void>
  onDownload: () => void | Promise<void>
  onEdit?: () => void
}

type ImagePreviewDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  images: ImagePreviewItem[]
  initialIndex: number
}

const minimumZoom = 0.1
const maximumZoom = 3

export function ImagePreviewDialog(props: ImagePreviewDialogProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const [currentIndex, setCurrentIndex] = useState(props.initialIndex)
  // A null zoom keeps the whole image fitted to the available viewport.
  const [zoom, setZoom] = useState<number | null>(null)
  const [rotation, setRotation] = useState(0)
  const [viewport, setViewport] = useState<HTMLDivElement | null>(null)
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 })
  const [imageSize, setImageSize] = useState<{
    src: string
    width: number
    height: number
  } | null>(null)
  const panRef = useRef<{
    pointerId: number
    x: number
    y: number
    left: number
    top: number
  } | null>(null)

  const safeCurrentIndex = Math.min(
    Math.max(currentIndex, 0),
    props.images.length - 1
  )
  const currentImage = props.images[safeCurrentIndex]
  const naturalSize = imageSize?.src === currentImage?.src ? imageSize : null
  const rotated = rotation % 180 !== 0
  const naturalWidth = naturalSize?.width ?? 0
  const naturalHeight = naturalSize?.height ?? 0
  const rotatedWidth = rotated ? naturalHeight : naturalWidth
  const rotatedHeight = rotated ? naturalWidth : naturalHeight
  const ready =
    rotatedWidth > 0 &&
    rotatedHeight > 0 &&
    viewportSize.width > 0 &&
    viewportSize.height > 0
  const fitZoom = ready
    ? Math.min(
        1,
        viewportSize.width / rotatedWidth,
        viewportSize.height / rotatedHeight
      )
    : 1
  const currentZoom = zoom ?? fitZoom
  const lowerZoomLimit = Math.min(minimumZoom, fitZoom)
  // Zoom the source image through its layout size instead of scaling a fitted preview.
  const imageWidth = Math.max(1, Math.floor(naturalWidth * currentZoom))
  const imageHeight = Math.max(1, Math.floor(naturalHeight * currentZoom))
  const contentWidth = rotated ? imageHeight : imageWidth
  const contentHeight = rotated ? imageWidth : imageHeight
  const canPan =
    contentWidth > viewportSize.width || contentHeight > viewportSize.height

  useEffect(() => {
    if (!props.open) return

    setCurrentIndex(props.initialIndex)
    setZoom(null)
    setRotation(0)
  }, [props.initialIndex, props.open])

  useLayoutEffect(() => {
    if (!viewport) return

    const measure = () => {
      const width = viewport.clientWidth
      const height = viewport.clientHeight
      setViewportSize((previous) =>
        previous.width === width && previous.height === height
          ? previous
          : { width, height }
      )
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(viewport)
    return () => observer.disconnect()
  }, [viewport])

  useLayoutEffect(() => {
    if (!viewport) return

    viewport.scrollLeft = Math.max(0, (contentWidth - viewport.clientWidth) / 2)
    viewport.scrollTop = Math.max(
      0,
      (contentHeight - viewport.clientHeight) / 2
    )
  }, [viewport, contentWidth, contentHeight, currentImage?.src])

  useEffect(() => {
    if (!viewport || !ready) return

    const handleWheel = (event: WheelEvent) => {
      if (event.deltaY === 0) return

      event.preventDefault()
      event.stopPropagation()

      const factor = event.deltaY < 0 ? 1.1 : 1 / 1.1
      setZoom((previous) =>
        Math.min(
          maximumZoom,
          Math.max(lowerZoomLimit, (previous ?? fitZoom) * factor)
        )
      )
    }
    viewport.addEventListener('wheel', handleWheel, { passive: false })
    return () => viewport.removeEventListener('wheel', handleWheel)
  }, [viewport, fitZoom, lowerZoomLimit, ready])

  if (!currentImage) return null

  const resetView = () => {
    setZoom(null)
    setRotation(0)
  }

  const changeImage = (nextIndex: number) => {
    if (props.images.length < 2) return

    const wrappedIndex =
      ((nextIndex % props.images.length) + props.images.length) %
      props.images.length
    setCurrentIndex(wrappedIndex)
    resetView()
  }

  const handlePanStart = (event: PointerEvent<HTMLImageElement>) => {
    if (!viewport || !canPan || event.button !== 0) return

    panRef.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      left: viewport.scrollLeft,
      top: viewport.scrollTop,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const handlePanMove = (event: PointerEvent<HTMLImageElement>) => {
    const pan = panRef.current
    if (!viewport || !pan || pan.pointerId !== event.pointerId) return

    viewport.scrollLeft = pan.left + pan.x - event.clientX
    viewport.scrollTop = pan.top + pan.y - event.clientY
  }

  const handlePanEnd = (event: PointerEvent<HTMLImageElement>) => {
    if (panRef.current?.pointerId !== event.pointerId) return

    panRef.current = null
    event.currentTarget.releasePointerCapture(event.pointerId)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (props.images.length < 2) return

    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      changeImage(safeCurrentIndex - 1)
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      changeImage(safeCurrentIndex + 1)
    }
  }

  const handleEdit = () => {
    currentImage.onEdit?.()
    props.onOpenChange(false)
  }

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent
        className='[&_[data-slot=dialog-close]]:bg-foreground/45 [&_[data-slot=dialog-close]]:text-background [&_[data-slot=dialog-close]]:hover:bg-foreground/60 inset-0 h-dvh max-h-none max-w-none translate-x-0 translate-y-0 overflow-hidden rounded-none bg-transparent p-0 shadow-none ring-0 data-closed:animate-none data-open:animate-none sm:max-w-none [&_[data-slot=dialog-close]]:backdrop-blur-md'
        overlayClassName='bg-black/30 supports-backdrop-filter:backdrop-blur-[1.5px]'
        onKeyDown={handleKeyDown}
      >
        <DialogTitle className='sr-only'>{t('Image preview')}</DialogTitle>
        <div
          className='relative flex h-full w-full min-w-0 flex-col items-center px-[4vw] py-[4vh]'
          onClick={() => props.onOpenChange(false)}
        >
          <div
            ref={setViewport}
            className='min-h-0 w-full flex-1 overflow-auto overscroll-contain'
          >
            <div
              className='relative min-h-full min-w-full overflow-hidden'
              style={{ width: contentWidth, height: contentHeight }}
            >
              <img
                key={currentImage.id}
                src={currentImage.src}
                alt={currentImage.alt}
                draggable={false}
                className={cn(
                  'absolute max-w-none rounded-lg select-none',
                  canPan && 'touch-none cursor-grab active:cursor-grabbing'
                )}
                style={{
                  width: imageWidth,
                  height: imageHeight,
                  left:
                    Math.max(
                      0,
                      Math.floor((viewportSize.width - contentWidth) / 2)
                    ) +
                    (contentWidth - imageWidth) / 2,
                  top:
                    Math.max(
                      0,
                      Math.floor((viewportSize.height - contentHeight) / 2)
                    ) +
                    (contentHeight - imageHeight) / 2,
                  transform:
                    rotation === 0 ? undefined : `rotate(${rotation}deg)`,
                  visibility: ready ? undefined : 'hidden',
                }}
                onLoad={(event) => {
                  setImageSize({
                    src: currentImage.src,
                    width: event.currentTarget.naturalWidth,
                    height: event.currentTarget.naturalHeight,
                  })
                }}
                onClick={(event) => event.stopPropagation()}
                onPointerDown={handlePanStart}
                onPointerMove={handlePanMove}
                onPointerUp={handlePanEnd}
                onPointerCancel={handlePanEnd}
                onLostPointerCapture={() => {
                  panRef.current = null
                }}
              />
            </div>
          </div>
          <div
            className='pointer-events-none flex w-full shrink-0 flex-col items-center gap-5 pt-5'
            onClick={(event) => event.stopPropagation()}
          >
            {currentImage.description && (
              <p className='bg-background/90 text-foreground pointer-events-auto mx-auto max-h-20 w-[min(92vw,960px)] overflow-auto rounded-lg border px-3 py-2 text-center text-xs leading-relaxed shadow-sm backdrop-blur-md'>
                {currentImage.description}
              </p>
            )}
            <div className='bg-background/95 pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 rounded-full border p-1.5 shadow-sm backdrop-blur-sm'>
              {props.images.length > 1 && (
                <>
                  <Button
                    type='button'
                    variant='ghost'
                    size='icon-sm'
                    onClick={() => changeImage(safeCurrentIndex - 1)}
                    aria-label={t('Previous image')}
                  >
                    <ChevronLeft className='size-3.5' aria-hidden='true' />
                  </Button>
                  <span className='text-muted-foreground min-w-12 text-center text-xs tabular-nums'>
                    {safeCurrentIndex + 1} / {props.images.length}
                  </span>
                  <Button
                    type='button'
                    variant='ghost'
                    size='icon-sm'
                    onClick={() => changeImage(safeCurrentIndex + 1)}
                    aria-label={t('Next image')}
                  >
                    <ChevronRight className='size-3.5' aria-hidden='true' />
                  </Button>
                </>
              )}
              <Button
                type='button'
                variant='ghost'
                size='icon-sm'
                onClick={() =>
                  setZoom((previous) =>
                    Math.max((previous ?? fitZoom) / 1.25, lowerZoomLimit)
                  )
                }
                disabled={!ready || currentZoom <= lowerZoomLimit}
                aria-label={t('Zoom out')}
              >
                <ZoomOut className='size-3.5' aria-hidden='true' />
              </Button>
              <TextTooltip content={t('View original size')}>
                <Button
                  type='button'
                  variant='ghost'
                  size='sm'
                  className='text-muted-foreground min-w-14 text-xs tabular-nums'
                  onClick={() => setZoom(1)}
                  disabled={!ready}
                  aria-label={t('View original size')}
                >
                  {formatNumber(currentZoom * 100, locale, {
                    maximumFractionDigits: 0,
                  })}
                  %
                </Button>
              </TextTooltip>
              <Button
                type='button'
                variant='ghost'
                size='icon-sm'
                onClick={() =>
                  setZoom((previous) =>
                    Math.min((previous ?? fitZoom) * 1.25, maximumZoom)
                  )
                }
                disabled={!ready || currentZoom >= maximumZoom}
                aria-label={t('Zoom in')}
              >
                <ZoomIn className='size-3.5' aria-hidden='true' />
              </Button>
              <Button
                type='button'
                variant='ghost'
                size='icon-sm'
                onClick={() =>
                  setRotation((currentRotation) => (currentRotation + 90) % 360)
                }
                aria-label={t('Rotate')}
              >
                <RotateCcw className='size-3.5' aria-hidden='true' />
              </Button>
              <Button
                type='button'
                variant='ghost'
                size='icon-sm'
                onClick={resetView}
                aria-label={t('Reset view')}
              >
                <RefreshCw className='size-3.5' aria-hidden='true' />
              </Button>
              <Button
                type='button'
                variant='ghost'
                size='icon-sm'
                onClick={() => void currentImage.onCopy()}
                aria-label={t('Copy image')}
              >
                <Copy className='size-3.5' aria-hidden='true' />
              </Button>
              <Button
                type='button'
                variant='ghost'
                size='icon-sm'
                onClick={() => void currentImage.onDownload()}
                aria-label={t('Download')}
              >
                <Download className='size-3.5' aria-hidden='true' />
              </Button>
              {currentImage.onEdit && (
                <Button
                  type='button'
                  variant='ghost'
                  size='icon-sm'
                  onClick={handleEdit}
                  aria-label={t('Edit this image')}
                >
                  <Pencil className='size-3.5' aria-hidden='true' />
                </Button>
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
