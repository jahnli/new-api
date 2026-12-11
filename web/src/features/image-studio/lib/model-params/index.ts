import { CUSTOM_SIZE } from '../../constants'
import type {
  GenerationRecord,
  ImageGenerationPayload,
  ImageStudioConfig,
  ImageStudioParameters,
  ReferenceImage,
  StudioMode,
} from '../../types'
import {
  DEFAULT_GEMINI_IMAGE_PARAMETERS,
  GEMINI_IMAGE_PARAMETERS,
  isGeminiImageModel,
} from './gemini-image/config'
import type { GeminiImageConfig } from './gemini-image/types'
import {
  GPT_IMAGE_PARAMETERS,
  getGptImageCapabilities,
} from './gpt-image/config'
import type { GptImageConfig } from './gpt-image/types'
import {
  DEFAULT_SEEDREAM_PARAMETERS,
  SEEDREAM_PARAMETERS,
  isSeedreamModel,
} from './seedream/config'
import type { SeedreamConfig } from './seedream/types'

export type ImageModelFamily = ImageStudioParameters['family']

export interface ImageModelRuntimeLimits {
  maxImages: number
  maxReferenceImages: number
  maxTotalImages: number | null
  usesGenerationEndpointForEdits: boolean
}

export interface GptImageAdapter {
  family: 'gpt-image'
  defaultParameters: GptImageConfig
  runtimeLimits: ImageModelRuntimeLimits
}

export interface SeedreamAdapter {
  family: 'seedream'
  defaultParameters: SeedreamConfig
  runtimeLimits: ImageModelRuntimeLimits
}

export interface GeminiImageAdapter {
  family: 'gemini-image'
  defaultParameters: GeminiImageConfig
  runtimeLimits: ImageModelRuntimeLimits
}

export type ImageModelAdapter =
  | GptImageAdapter
  | SeedreamAdapter
  | GeminiImageAdapter

export function resolveImageModelAdapter(
  model: string
): ImageModelAdapter | null {
  if (isGeminiImageModel(model)) {
    return {
      family: 'gemini-image',
      defaultParameters: DEFAULT_GEMINI_IMAGE_PARAMETERS,
      runtimeLimits: GEMINI_IMAGE_PARAMETERS.runtimeLimits,
    }
  }
  const gptCapabilities = getGptImageCapabilities(model)
  if (gptCapabilities) {
    return {
      family: 'gpt-image',
      defaultParameters: gptCapabilities.defaultParameters,
      runtimeLimits: gptCapabilities.runtimeLimits,
    }
  }
  if (isSeedreamModel(model)) {
    return {
      family: 'seedream',
      defaultParameters: DEFAULT_SEEDREAM_PARAMETERS,
      runtimeLimits: SEEDREAM_PARAMETERS.runtimeLimits,
    }
  }
  return null
}

export function isSupportedImageModel(model: string): boolean {
  return resolveImageModelAdapter(model) !== null
}

export function getImageModelRuntimeLimits(
  model: string
): ImageModelRuntimeLimits | null {
  return resolveImageModelAdapter(model)?.runtimeLimits ?? null
}

export function createDefaultParametersForModel(
  model: string
): ImageStudioParameters | null {
  const adapter = resolveImageModelAdapter(model)
  return adapter ? { ...adapter.defaultParameters } : null
}

export function normalizeConfigForModel(
  config: ImageStudioConfig,
  mode: StudioMode = 'generate'
): ImageStudioConfig | null {
  const adapter = resolveImageModelAdapter(config.model)
  if (!adapter) return null
  if (adapter.family === 'gemini-image') {
    return {
      ...config,
      parameters: GEMINI_IMAGE_PARAMETERS.normalizeParameters(
        config.parameters.family === 'gemini-image'
          ? config.parameters
          : adapter.defaultParameters
      ),
    }
  }
  if (adapter.family === 'gpt-image') {
    const sourceParameters =
      config.parameters.family === 'gpt-image'
        ? config.parameters
        : adapter.defaultParameters
    return {
      ...config,
      parameters: GPT_IMAGE_PARAMETERS.normalizeParameters(
        sourceParameters,
        config.model,
        mode
      ),
    }
  }
  const sourceParameters =
    config.parameters.family === 'seedream'
      ? config.parameters
      : adapter.defaultParameters
  return {
    ...config,
    parameters: SEEDREAM_PARAMETERS.normalizeParameters(sourceParameters),
  }
}

export function isCustomSizeValid(config: ImageStudioConfig): boolean {
  const adapter = resolveImageModelAdapter(config.model)
  if (!adapter || adapter.family !== config.parameters.family) return false
  if (config.parameters.family === 'gemini-image') {
    return true
  }
  if (config.parameters.family === 'gpt-image') {
    return GPT_IMAGE_PARAMETERS.isCustomSizeValid(
      config.parameters,
      config.model
    )
  }
  return SEEDREAM_PARAMETERS.isCustomSizeValid(config.parameters)
}

export function resolveParameterSize(
  parameters: ImageStudioParameters
): string {
  if (parameters.family === 'gemini-image') {
    return parameters.size
  }
  if (parameters.size !== CUSTOM_SIZE) return parameters.size
  return `${parameters.customWidth}x${parameters.customHeight}`
}

export function getImageRequestCount(
  parameters: ImageStudioParameters
): number {
  return parameters.n ?? 1
}

export function buildImageGenerationPayload(
  config: ImageStudioConfig,
  prompt: string,
  mode: StudioMode,
  referenceImages: ReferenceImage[]
): ImageGenerationPayload {
  const adapter = resolveImageModelAdapter(config.model)
  if (!adapter || adapter.family !== config.parameters.family) {
    throw new Error(`Unsupported image model: ${config.model}`)
  }
  if (config.parameters.family === 'gemini-image') {
    return {
      model: config.model,
      group: config.group,
      prompt,
      gemini: GEMINI_IMAGE_PARAMETERS.buildPayload(
        config.parameters,
        prompt,
        mode,
        referenceImages
      ),
    }
  }
  let modelPayload: Partial<ImageGenerationPayload>
  if (config.parameters.family === 'gpt-image') {
    modelPayload = GPT_IMAGE_PARAMETERS.buildPayload(
      config.parameters,
      mode,
      config.model
    )
  } else {
    modelPayload = SEEDREAM_PARAMETERS.buildPayload(config.parameters)
  }
  const payload: ImageGenerationPayload = {
    model: config.model,
    group: config.group,
    prompt,
    ...modelPayload,
  }
  const size = resolveParameterSize(config.parameters)
  if (config.parameters.family === 'seedream' && size && size !== 'auto') {
    payload.size = size
  }
  if (mode === 'edit') {
    payload.image = referenceImages.map((image) => image.dataUrl)
  }
  return payload
}

export function restoreParametersFromRecord(
  record: GenerationRecord
): ImageStudioParameters | null {
  const adapter = resolveImageModelAdapter(record.model)
  if (!adapter) return null
  if (adapter.family === 'gemini-image') {
    return GEMINI_IMAGE_PARAMETERS.normalizeParameters(
      record.parameterSnapshot?.family === 'gemini-image'
        ? record.parameterSnapshot
        : { ...adapter.defaultParameters, size: record.size, n: record.n }
    )
  }
  if (
    record.parameterSnapshot?.family === 'gpt-image' &&
    adapter.family === 'gpt-image'
  ) {
    return GPT_IMAGE_PARAMETERS.normalizeParameters(
      record.parameterSnapshot,
      record.model
    )
  }
  if (
    record.parameterSnapshot?.family === 'seedream' &&
    adapter.family === 'seedream'
  ) {
    return SEEDREAM_PARAMETERS.normalizeParameters(record.parameterSnapshot)
  }
  if (adapter.family === 'gpt-image') {
    return GPT_IMAGE_PARAMETERS.normalizeParameters(
      {
        ...adapter.defaultParameters,
        size: record.size || adapter.defaultParameters.size,
        quality: record.quality ?? adapter.defaultParameters.quality,
        moderation: record.moderation ?? adapter.defaultParameters.moderation,
        outputFormat:
          record.outputFormat ?? adapter.defaultParameters.outputFormat,
        n: record.n,
      },
      record.model
    )
  }
  return SEEDREAM_PARAMETERS.normalizeParameters({
    ...adapter.defaultParameters,
    size: record.size || adapter.defaultParameters.size,
    outputFormat: record.outputFormat ?? adapter.defaultParameters.outputFormat,
    n: record.n,
  })
}
