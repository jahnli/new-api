/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { useQuery } from '@tanstack/react-query'
import { useState, useEffect, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { Combobox } from '@/components/ui/combobox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { getUserModels } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'
import { readCachedStatus } from '@/lib/status-query'

import { buildCCSwitchURL } from '../../lib/cc-switch-import'
import {
  defaultHarnessProtocol,
  getImportServerRoot,
  type HarnessProtocol,
} from '../../lib/provider-import'
import { HarnessProtocolField } from './harness-protocol-field'

const APP_CONFIGS = {
  codex: {
    label: 'ChatGPT',
    modelFields: [{ key: 'model', labelKey: 'Primary Model', required: true }],
  },
  claude: {
    label: 'Claude',
    modelFields: [
      { key: 'model', labelKey: 'Primary Model', required: true },
      { key: 'haikuModel', labelKey: 'Haiku Model', required: false },
      { key: 'sonnetModel', labelKey: 'Sonnet Model', required: false },
      { key: 'opusModel', labelKey: 'Opus Model', required: false },
    ],
  },
  gemini: {
    label: 'Gemini',
    modelFields: [{ key: 'model', labelKey: 'Primary Model', required: true }],
  },
  dsh: {
    label: 'DeepSeek Harness',
    modelFields: [{ key: 'model', labelKey: 'Primary Model', required: true }],
  },
} as const

type AppType = keyof typeof APP_CONFIGS

const DEFAULT_APP: AppType = 'codex'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  tokenKey: string
}

export function CCSwitchDialog(props: Props) {
  const { t } = useTranslation()
  const [app, setApp] = useState<AppType>(DEFAULT_APP)
  const [customName, setCustomName] = useState<string | null>(null)
  const [protocol, setProtocol] = useState<HarnessProtocol>(
    defaultHarnessProtocol
  )
  const [models, setModels] = useState<Record<string, string>>({})

  const { data: modelsData } = useQuery({
    queryKey: ['user-models-ccswitch'],
    queryFn: async () => requireServerSuccess(await getUserModels()),
    enabled: props.open,
    staleTime: 5 * 60 * 1000,
  })

  const modelOptions = useMemo(() => {
    const items = modelsData?.data ?? []
    return items.map((m) => ({ value: m, label: m }))
  }, [modelsData?.data])

  useEffect(() => {
    if (props.open) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setModels({})
      setApp(DEFAULT_APP)
      setCustomName(null)
    }
  }, [props.open])

  const currentConfig = APP_CONFIGS[app]
  const defaultName =
    app === 'dsh' ? 'My DeepSeek' : `My ${currentConfig.label}`
  const name = customName ?? defaultName

  const handleAppChange = (val: string) => {
    const appVal = val as AppType
    setApp(appVal)
    setProtocol(defaultHarnessProtocol)
    setCustomName(null)
    setModels({})
  }

  const handleSubmit = () => {
    if (!models.model) {
      toast.warning(t('Please select a primary model'))
      return
    }
    const key = props.tokenKey.startsWith('sk-')
      ? props.tokenKey
      : `sk-${props.tokenKey}`
    const configuredAddress = readCachedStatus()?.server_address
    const address =
      (typeof configuredAddress === 'string' && configuredAddress.trim()) ||
      window.location.origin
    const serverAddress = app === 'dsh' ? getImportServerRoot(address) : address
    if (!serverAddress) {
      toast.error(t('Invalid inference server address'))
      return
    }
    const url = buildCCSwitchURL(
      app,
      name.trim(),
      models,
      key,
      serverAddress,
      protocol
    )
    window.open(url, '_blank', 'noopener,noreferrer')
    props.onOpenChange(false)
  }

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('Import to CC Switch')}
      contentClassName='gap-6 sm:max-w-152'
      bodyClassName='py-3 sm:py-5'
      footer={
        <>
          <Button variant='outline' onClick={() => props.onOpenChange(false)}>
            {t('Cancel')}
          </Button>
          <Button onClick={handleSubmit} disabled={!name.trim()}>
            {t('Open CC Switch')}
          </Button>
        </>
      }
    >
      <div className='flex flex-col gap-6'>
        <div className='space-y-2'>
          <Label id='cc-switch-application'>{t('Application')}</Label>
          <RadioGroup
            aria-labelledby='cc-switch-application'
            value={app}
            onValueChange={handleAppChange}
            className='flex flex-wrap gap-x-6 gap-y-4'
          >
            {(
              Object.entries(APP_CONFIGS) as [
                AppType,
                (typeof APP_CONFIGS)[AppType],
              ][]
            ).map(([key, cfg]) => (
              <div key={key} className='flex items-center gap-2'>
                <RadioGroupItem value={key} id={`app-${key}`} />
                <Label htmlFor={`app-${key}`} className='cursor-pointer'>
                  {cfg.label}
                </Label>
              </div>
            ))}
          </RadioGroup>
        </div>

        <div className='space-y-2'>
          <Label htmlFor='cc-switch-name'>{t('Name')}</Label>
          <Input
            id='cc-switch-name'
            value={name}
            onChange={(event) => setCustomName(event.target.value)}
            placeholder={defaultName}
          />
        </div>

        {app === 'dsh' && (
          <HarnessProtocolField
            hideChatCompletions
            value={protocol}
            onChange={setProtocol}
          />
        )}

        {currentConfig.modelFields.map((field) => (
          <div key={field.key} className='space-y-2'>
            <Label htmlFor={`cc-switch-${field.key}`} required={field.required}>
              {t(field.labelKey)}
            </Label>
            <Combobox
              id={`cc-switch-${field.key}`}
              aria-label={t(field.labelKey)}
              options={modelOptions}
              value={models[field.key] || ''}
              onValueChange={(v) =>
                setModels((prev) => ({ ...prev, [field.key]: v ?? '' }))
              }
              placeholder={t('Select or enter model name')}
              emptyText={t('No models found')}
            />
          </div>
        ))}
      </div>
    </Dialog>
  )
}
