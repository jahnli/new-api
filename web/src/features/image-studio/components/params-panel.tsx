import { Minus, Plus } from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'

import { ModelGroupSelector } from '@/components/model-group-selector'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

import {
  getImageRequestCount,
  normalizeConfigForModel,
  resolveImageModelAdapter,
} from '../lib/model-params'
import { GeminiImageParams } from '../lib/model-params/gemini-image/params'
import { GptImageParams } from '../lib/model-params/gpt-image/params'
import type { GptImageConfigUpdater } from '../lib/model-params/gpt-image/types'
import { SeedreamParams } from '../lib/model-params/seedream/params'
import type { SeedreamConfigUpdater } from '../lib/model-params/seedream/types'
import type {
  GroupOption,
  ImageStudioConfig,
  ImageStudioParameters,
  ModelOption,
  StudioMode,
} from '../types'

interface ParamsPanelProps {
  config: ImageStudioConfig
  updateModel: (model: string) => void
  updateGroup: (group: string) => void
  updateParameters: (parameters: ImageStudioParameters) => void
  updateGptImageConfig: GptImageConfigUpdater
  updateSeedreamConfig: SeedreamConfigUpdater
  groups: GroupOption[]
  models: ModelOption[]
  isLoadingModels: boolean
  disabled: boolean
  mode?: StudioMode
}

export function ParamsPanel(props: ParamsPanelProps) {
  const { t } = useTranslation()
  const countId = useId()
  const adapter = resolveImageModelAdapter(props.config.model)
  const normalized = normalizeConfigForModel(props.config, props.mode)
  const parameters = normalized?.parameters
  let maxImages = adapter?.runtimeLimits.maxImages ?? 1
  if (parameters?.family === 'gpt-image' && parameters.outputFormat === 'svg') {
    maxImages = 1
  }
  const count = parameters ? getImageRequestCount(parameters) : 1
  const updateCount = (value: number) => {
    if (!parameters) return
    const n = Number.isFinite(value)
      ? Math.min(maxImages, Math.max(1, Math.trunc(value)))
      : 1
    props.updateParameters({ ...parameters, n })
  }

  let modelParameters: React.ReactNode = null
  if (
    adapter?.family === 'gemini-image' &&
    props.config.parameters.family === 'gemini-image'
  ) {
    modelParameters = (
      <GeminiImageParams
        config={props.config.parameters}
        updateConfig={props.updateParameters}
        disabled={props.disabled}
      />
    )
  }
  if (
    adapter?.family === 'gpt-image' &&
    props.config.parameters.family === 'gpt-image'
  ) {
    modelParameters = (
      <GptImageParams
        model={props.config.model}
        mode={props.mode}
        config={props.config.parameters}
        updateConfig={props.updateGptImageConfig}
        disabled={props.disabled}
      />
    )
  } else if (
    adapter?.family === 'seedream' &&
    props.config.parameters.family === 'seedream'
  ) {
    modelParameters = (
      <SeedreamParams
        config={props.config.parameters}
        updateConfig={props.updateSeedreamConfig}
        disabled={props.disabled}
      />
    )
  }

  return (
    <div className='flex flex-col gap-4'>
      <div className='flex flex-col gap-1.5'>
        <Label className='text-muted-foreground text-xs font-medium'>
          {t('Model')}
        </Label>
        <ModelGroupSelector
          selectedModel={props.config.model}
          models={props.models}
          onModelChange={props.updateModel}
          selectedGroup={props.config.group}
          groups={props.groups}
          onGroupChange={props.updateGroup}
          disabled={props.disabled || props.isLoadingModels}
        />
      </div>
      {parameters && (
        <div className='flex flex-col gap-1.5'>
          <Label
            htmlFor={countId}
            className='text-muted-foreground text-xs font-medium'
          >
            {t('Image count')}
          </Label>
          <div className='flex w-full items-center justify-between gap-2'>
            <Button
              type='button'
              variant='outline'
              size='icon'
              className='size-8'
              onClick={() => updateCount(count - 1)}
              disabled={props.disabled || count <= 1}
              aria-label={t('Decrease count')}
            >
              <Minus className='size-3.5' />
            </Button>
            <Input
              id={countId}
              type='number'
              min={1}
              max={maxImages}
              step={1}
              value={count}
              onChange={(event) => updateCount(Number(event.target.value))}
              disabled={props.disabled}
              className='h-8 min-w-0 flex-1 text-center font-medium tabular-nums'
            />
            <Button
              type='button'
              variant='outline'
              size='icon'
              className='size-8'
              onClick={() => updateCount(count + 1)}
              disabled={props.disabled || count >= maxImages}
              aria-label={t('Increase count')}
            >
              <Plus className='size-3.5' />
            </Button>
          </div>
        </div>
      )}
      {modelParameters}
    </div>
  )
}
