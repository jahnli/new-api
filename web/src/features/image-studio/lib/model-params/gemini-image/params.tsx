import { useTranslation } from 'react-i18next'

import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

import {
  GEMINI_IMAGE_COMMON_SIZES,
  GEMINI_IMAGE_PARAMETERS,
  GEMINI_IMAGE_SIZE_PRESETS,
} from './config'
import type { GeminiImageConfig } from './types'

interface GeminiImageParamsProps {
  config: GeminiImageConfig
  updateConfig: (parameters: GeminiImageConfig) => void
  disabled: boolean
}

export function GeminiImageParams(props: GeminiImageParamsProps) {
  const { t } = useTranslation()
  const config = GEMINI_IMAGE_PARAMETERS.normalizeParameters(props.config)
  const sizeValue = `${config.size}/${config.aspectRatio}`
  const sizeOptions = GEMINI_IMAGE_SIZE_PRESETS.filter(
    (preset) =>
      GEMINI_IMAGE_COMMON_SIZES.includes(preset.value) ||
      preset.value === sizeValue
  ).map((preset) => {
    let label = `${preset.size} · ${preset.dimensions} · ${preset.aspectRatio}`
    if (preset.aspectRatio === 'auto') {
      label = preset.size === '1K' ? t('Auto') : `${preset.size} · ${t('Auto')}`
    }
    return { ...preset, label }
  })
  const fields = [
    {
      key: 'background',
      label: t('Background'),
      options: GEMINI_IMAGE_PARAMETERS.backgrounds,
    },
    {
      key: 'thinkingLevel',
      label: t('Thinking level'),
      options: GEMINI_IMAGE_PARAMETERS.thinkingLevels,
    },
  ] as const
  const labels: Record<string, string> = {
    auto: t('Auto'),
    AUTO: t('Auto'),
    OPAQUE: t('opaque'),
    TRANSPARENT: t('transparent'),
    MINIMAL: t('Minimal'),
    MEDIUM: t('Medium'),
    HIGH: t('High'),
  }

  return (
    <div className='flex flex-col gap-4'>
      <div className='flex flex-col gap-1.5'>
        <Label
          htmlFor='gemini-image-size'
          className='text-muted-foreground text-xs font-medium'
        >
          {t('Image size')}
        </Label>
        <Select
          value={sizeValue}
          onValueChange={(value) => {
            const preset = GEMINI_IMAGE_SIZE_PRESETS.find(
              (item) => item.value === value
            )
            if (!preset) return
            props.updateConfig({
              ...config,
              size: preset.size,
              aspectRatio: preset.aspectRatio,
            })
          }}
          disabled={props.disabled}
        >
          <SelectTrigger id='gemini-image-size' className='w-full'>
            <SelectValue className='tabular-nums'>
              {sizeOptions.find((option) => option.value === sizeValue)?.label}
            </SelectValue>
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false} className='max-h-80'>
            <SelectGroup>
              {sizeOptions.map((option) => (
                <SelectItem
                  key={option.value}
                  value={option.value}
                  className='pr-7 pl-5 tabular-nums'
                >
                  {option.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>
      {fields.map((field) => (
        <div key={field.key} className='flex flex-col gap-1.5'>
          <Label
            htmlFor={`gemini-image-${field.key}`}
            className='text-muted-foreground text-xs font-medium'
          >
            {field.label}
          </Label>
          <Select
            value={props.config[field.key]}
            onValueChange={(value) => {
              if (value !== null) {
                props.updateConfig({ ...props.config, [field.key]: value })
              }
            }}
            disabled={props.disabled}
          >
            <SelectTrigger id={`gemini-image-${field.key}`} className='w-full'>
              <SelectValue>
                {labels[props.config[field.key]] ?? props.config[field.key]}
              </SelectValue>
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              <SelectGroup>
                {field.options.map((value) => (
                  <SelectItem key={value} value={value}>
                    {labels[value] ?? value}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
      ))}
    </div>
  )
}
