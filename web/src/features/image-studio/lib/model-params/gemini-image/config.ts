import { t } from 'i18next'

import type { ReferenceImage, StudioMode } from '../../../types'
import type { GeminiImageConfig, GeminiImageRequest } from './types'

export const GEMINI_IMAGE_INPUT_ACCEPT =
  'image/png,image/jpeg,image/webp,image/heic,image/heif'
export const GEMINI_IMAGE_MAX_REQUEST_BYTES = 20_000_000

export function isGeminiImageModel(model: string): boolean {
  return model.toLowerCase() === 'gemini-nano-banana-3'
}

export const DEFAULT_GEMINI_IMAGE_PARAMETERS: GeminiImageConfig = {
  family: 'gemini-image',
  n: 1,
  size: '1K',
  aspectRatio: 'auto',
  background: 'AUTO',
  thinkingLevel: 'MEDIUM',
}

// Official Nano Banana 3 output dimensions, ordered by 1K, 2K, 4K, and 8K.
// https://aistudio.google.com/docs/image-generation#aspect-ratios-and-image-size
const GEMINI_IMAGE_DIMENSIONS: Record<string, readonly string[]> = {
  '1:1': ['1024×1024', '2048×2048', '4096×4096', '8192×8192'],
  '3:2': ['1248×832', '2496×1664', '4992×3328', '9984×6656'],
  '2:3': ['832×1248', '1664×2496', '3328×4992', '6656×9984'],
  '16:9': ['1344×756', '2720×1530', '5440×3060', '10880×6120'],
  '9:16': ['756×1344', '1530×2720', '3060×5440', '6120×10880'],
  '4:3': ['1152×864', '2336×1752', '4672×3504', '9344×7008'],
  '3:4': ['864×1152', '1752×2336', '3504×4672', '7008×9344'],
  '5:4': ['1120×895', '2272×1817', '4544×3634', '9088×7268'],
  '4:5': ['895×1120', '1817×2272', '3634×4544', '7268×9088'],
  '21:9': ['1493×640', '3061×1312', '6122×2624', '12244×5248'],
  '4:1': ['2048×512', '4096×1024', '8192×2048', '16384×4096'],
  '1:4': ['512×2048', '1024×4096', '2048×8192', '4096×16384'],
  '8:1': ['2816×352', '5632×704', '11264×1408', '22528×2816'],
  '1:8': ['352×2816', '704×5632', '1408×11264', '2816×22528'],
}

export const GEMINI_IMAGE_PARAMETERS = {
  imageSizes: ['1K', '2K', '4K', '8K'],
  aspectRatios: [
    'auto',
    '1:1',
    '1:4',
    '1:8',
    '2:3',
    '3:2',
    '3:4',
    '4:1',
    '4:3',
    '4:5',
    '5:4',
    '8:1',
    '9:16',
    '16:9',
    '21:9',
  ],
  backgrounds: ['AUTO', 'OPAQUE', 'TRANSPARENT'],
  thinkingLevels: ['MINIMAL', 'MEDIUM', 'HIGH'],
  runtimeLimits: {
    // Studio batch limit: each slot sends a separate native request.
    maxImages: 8,
    maxReferenceImages: 14,
    maxTotalImages: null,
    usesGenerationEndpointForEdits: true,
  },
  normalizeParameters(parameters: GeminiImageConfig): GeminiImageConfig {
    return {
      family: 'gemini-image',
      n: Number.isFinite(parameters.n)
        ? Math.min(
            this.runtimeLimits.maxImages,
            Math.max(1, Math.trunc(parameters.n ?? 1))
          )
        : 1,
      size: this.imageSizes.includes(parameters.size)
        ? parameters.size
        : DEFAULT_GEMINI_IMAGE_PARAMETERS.size,
      aspectRatio: this.aspectRatios.includes(parameters.aspectRatio)
        ? parameters.aspectRatio
        : DEFAULT_GEMINI_IMAGE_PARAMETERS.aspectRatio,
      background: this.backgrounds.includes(parameters.background)
        ? parameters.background
        : DEFAULT_GEMINI_IMAGE_PARAMETERS.background,
      thinkingLevel: this.thinkingLevels.includes(parameters.thinkingLevel)
        ? parameters.thinkingLevel
        : DEFAULT_GEMINI_IMAGE_PARAMETERS.thinkingLevel,
    }
  },
  buildPayload(
    parameters: GeminiImageConfig,
    prompt: string,
    mode: StudioMode,
    referenceImages: ReferenceImage[]
  ): GeminiImageRequest {
    const normalized = this.normalizeParameters(parameters)
    const parts: GeminiImageRequest['contents'][number]['parts'] = [
      { text: prompt },
    ]
    if (mode === 'edit') {
      if (
        referenceImages.length < 1 ||
        referenceImages.length > this.runtimeLimits.maxReferenceImages
      ) {
        throw new Error(
          t('Gemini image editing requires between 1 and 14 reference images.')
        )
      }
      for (const reference of referenceImages) {
        const match =
          /^data:(image\/(?:png|jpeg|webp|heic|heif));base64,([A-Za-z0-9+/]+={0,2})$/.exec(
            reference.dataUrl
          )
        if (!match) {
          throw new Error(
            t(
              'Gemini reference images must be PNG, JPEG, WebP, HEIC, or HEIF files.'
            )
          )
        }
        parts.push({ inlineData: { mimeType: match[1], data: match[2] } })
      }
    }
    const payload: GeminiImageRequest = {
      contents: [{ role: 'user', parts }],
      generationConfig: {
        responseModalities: ['TEXT', 'IMAGE'],
        imageConfig: {
          imageSize: normalized.size,
          ...(normalized.aspectRatio === 'auto'
            ? {}
            : { aspectRatio: normalized.aspectRatio }),
          background: normalized.background,
        },
        thinkingConfig: { thinkingLevel: normalized.thinkingLevel },
      },
    }
    if (
      new TextEncoder().encode(JSON.stringify(payload)).byteLength >=
      GEMINI_IMAGE_MAX_REQUEST_BYTES
    ) {
      throw new Error(
        t(
          'Gemini image requests must be smaller than 20 MB, including reference images.'
        )
      )
    }
    return payload
  },
}

export const GEMINI_IMAGE_SIZE_PRESETS =
  GEMINI_IMAGE_PARAMETERS.imageSizes.flatMap((size, index) => [
    { value: `${size}/auto`, size, aspectRatio: 'auto', dimensions: '' },
    ...Object.entries(GEMINI_IMAGE_DIMENSIONS).map(
      ([aspectRatio, dimensions]) => ({
        value: `${size}/${aspectRatio}`,
        size,
        aspectRatio,
        dimensions: dimensions[index],
      })
    ),
  ])

export const GEMINI_IMAGE_COMMON_SIZES = [
  '1K/auto',
  '1K/1:1',
  '1K/3:2',
  '1K/2:3',
  '2K/1:1',
  '2K/16:9',
  '2K/9:16',
  '4K/16:9',
  '4K/9:16',
  '8K/1:1',
  '8K/16:9',
  '8K/9:16',
]
