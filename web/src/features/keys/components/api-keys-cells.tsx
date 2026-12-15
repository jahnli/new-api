import {
  Check,
  Copy,
  Loader2,
  ArrowRightLeft,
  ExternalLink,
  ChevronDown,
  Bird,
} from 'lucide-react'
import { useState, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { BadgeCell } from '@/components/data-table'
import { MaskedValueTrigger } from '@/components/masked-value-display'
import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuShortcut,
} from '@/components/ui/dropdown-menu'
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { useChatPresets } from '@/features/chat/hooks/use-chat-presets'
import { useStatus } from '@/hooks/use-status'
import { getUserModels } from '@/lib/api'
import { copyToClipboard } from '@/lib/copy-to-clipboard'
import { useAuthStore } from '@/stores/auth-store'

import { buildAstrLinkImportUrl, getAstrLinkModelGroups } from '../lib'
import type { ApiKey } from '../types'
import { useApiKeys } from './api-keys-provider'

export function ApiKeyCell({ apiKey }: { apiKey: ApiKey }) {
  const { t } = useTranslation()
  const {
    resolveRealKey,
    resolvedKeys,
    loadingKeys,
    copiedKeyId,
    markKeyCopied,
  } = useApiKeys()
  const [popoverOpen, setPopoverOpen] = useState(false)

  const isLoading = !!loadingKeys[apiKey.id]
  const resolvedFullKey = resolvedKeys[apiKey.id]
  const isCopied = copiedKeyId === apiKey.id
  const maskedKey = `sk-${apiKey.key}`

  const handlePopoverOpen = useCallback(
    (open: boolean) => {
      setPopoverOpen(open)
      if (open && !resolvedFullKey) {
        resolveRealKey(apiKey.id)
      }
    },
    [resolvedFullKey, resolveRealKey, apiKey.id]
  )

  const handleCopy = useCallback(async () => {
    const realKey = resolvedFullKey || (await resolveRealKey(apiKey.id))
    if (!realKey) return

    const ok = await copyToClipboard(realKey)
    if (ok) markKeyCopied(apiKey.id)
  }, [resolvedFullKey, resolveRealKey, apiKey.id, markKeyCopied])

  let copyIcon = <Copy className='size-3.5' />
  let copyTooltip = t('Copy API key')
  if (isLoading) {
    copyIcon = <Loader2 className='size-3.5 animate-spin' />
    copyTooltip = t('Loading...')
  } else if (isCopied) {
    copyIcon = <Check className='size-3.5 text-green-600' />
    copyTooltip = t('Copied!')
  }

  return (
    <div className='flex max-w-full min-w-0 items-center'>
      <Popover open={popoverOpen} onOpenChange={handlePopoverOpen}>
        <PopoverTrigger render={<MaskedValueTrigger />}>
          <span className='truncate'>{maskedKey}</span>
        </PopoverTrigger>
        <PopoverContent
          className='w-auto max-w-[min(90vw,28rem)]'
          align='start'
        >
          <div className='space-y-2'>
            <p className='text-muted-foreground text-xs'>{t('Full API Key')}</p>
            {isLoading ? (
              <div className='flex items-center gap-2 py-2'>
                <Loader2 className='size-3.5 animate-spin' />
                <span className='text-muted-foreground text-xs'>
                  {t('Loading...')}
                </span>
              </div>
            ) : (
              <input
                readOnly
                value={resolvedFullKey || maskedKey}
                autoFocus
                onFocus={(e) => e.target.select()}
                className='bg-muted/50 w-full min-w-[280px] rounded-md border px-3 py-2 font-mono text-xs outline-none'
              />
            )}
          </div>
        </PopoverContent>
      </Popover>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant='ghost'
              size='icon'
              className='size-7 shrink-0'
              onClick={handleCopy}
              disabled={isLoading}
            />
          }
        >
          {copyIcon}
        </TooltipTrigger>
        <TooltipContent>{copyTooltip}</TooltipContent>
      </Tooltip>
    </div>
  )
}

type ApiKeyRestrictionProps = {
  apiKey: ApiKey
  detailsTrigger?: 'hover' | 'click'
}

export function ModelLimitsCell(props: ApiKeyRestrictionProps) {
  const { t } = useTranslation()
  const models = props.apiKey.model_limits_enabled
    ? (props.apiKey.model_limits || '').split(',').filter(Boolean)
    : []

  return (
    <ApiKeyRestrictionCell
      items={models}
      label={t('{{count}} models', { count: models.length })}
      title={t('Models')}
      emptyLabel={t('Unlimited')}
      detailsTrigger={props.detailsTrigger}
    />
  )
}

export function IpRestrictionsCell(props: ApiKeyRestrictionProps) {
  const { t } = useTranslation()
  const ips = (props.apiKey.allow_ips || '')
    .split('\n')
    .map((ip) => ip.trim())
    .filter(Boolean)

  return (
    <ApiKeyRestrictionCell
      items={ips}
      label={t('{{count}} IP(s)', { count: ips.length })}
      title={t('IP Restriction')}
      emptyLabel={t('No restriction')}
      detailsTrigger={props.detailsTrigger}
    />
  )
}

function ApiKeyRestrictionCell(props: {
  items: string[]
  label: string
  title: string
  emptyLabel: string
  detailsTrigger?: 'hover' | 'click'
}) {
  if (!props.items.length) {
    if (props.detailsTrigger === 'click') {
      return (
        <span className='inline-flex items-center gap-1.5 text-xs'>
          <span className='text-muted-foreground'>{props.title}</span>
          <span>{props.emptyLabel}</span>
        </span>
      )
    }
    return (
      <StatusBadge
        label={props.emptyLabel}
        variant='neutral'
        copyable={false}
        className='-ml-1.5'
      />
    )
  }

  const details = (
    <div className='max-h-[200px] space-y-1 overflow-y-auto text-xs'>
      {props.items.map((item) => (
        <div key={item} className='font-mono break-all'>
          {item}
        </div>
      ))}
    </div>
  )

  if (props.detailsTrigger === 'click') {
    return (
      <Popover>
        <PopoverTrigger
          render={
            <Button
              variant='ghost'
              size='sm'
              aria-label={`${props.title}: ${props.label}`}
              className='h-7 max-w-full justify-start px-0 text-xs font-normal underline decoration-dotted underline-offset-4'
            />
          }
        >
          {props.label}
        </PopoverTrigger>
        <PopoverContent align='start' className='max-w-[calc(100vw-2rem)]'>
          <PopoverTitle>{props.title}</PopoverTitle>
          {details}
        </PopoverContent>
      </Popover>
    )
  }

  return (
    <Tooltip>
      <TooltipTrigger render={<BadgeCell />}>
        <StatusBadge label={props.label} variant='neutral' copyable={false} />
      </TooltipTrigger>
      <TooltipContent side='top' className='max-w-xs'>
        {details}
      </TooltipContent>
    </Tooltip>
  )
}

export function QuickImportCell({ apiKey }: { apiKey: ApiKey }) {
  const { t } = useTranslation()
  const {
    resolveRealKey,
    loadingKeys,
    setResolvedKey,
    setCurrentRow,
    setOpen,
  } = useApiKeys()

  const { status } = useStatus()
  const { serverAddress } = useChatPresets()
  const userGroup = useAuthStore((s) => s.auth.user?.group) ?? ''
  const [confirmAstrLink, setConfirmAstrLink] = useState(false)
  const [isOpeningAstrLink, setIsOpeningAstrLink] = useState(false)
  const systemName =
    (typeof status?.system_name === 'string' && status.system_name) ||
    (typeof status?.data?.system_name === 'string' &&
      status.data.system_name) ||
    ''

  const handleOpenAstrLink = useCallback(async () => {
    if (isOpeningAstrLink) return
    setConfirmAstrLink(false)
    setIsOpeningAstrLink(true)
    try {
      const hasExplicitLimits =
        apiKey.model_limits_enabled &&
        Boolean(apiKey.model_limits?.split(',').some((item) => item.trim()))

      let modelsPromise: Promise<string[]>
      if (hasExplicitLimits) {
        modelsPromise = Promise.resolve([])
      } else {
        const groups = getAstrLinkModelGroups({
          tokenGroup: apiKey.group,
          autoGroups: apiKey.auto_groups,
          userGroup,
        })
        const request =
          groups === null
            ? getUserModels().then((res) => [res])
            : Promise.all(groups.map((group) => getUserModels(group)))
        modelsPromise = request
          .then((results) =>
            results.flatMap((res) =>
              res.success && Array.isArray(res.data) ? res.data : []
            )
          )
          .catch(() => [])
      }

      const [realKey, fetchedModels] = await Promise.all([
        resolveRealKey(apiKey.id),
        modelsPromise,
      ])
      if (!realKey) return

      const fallbackOrigin =
        typeof window !== 'undefined' ? window.location.origin : undefined
      const astrLinkUrl = buildAstrLinkImportUrl({
        serverAddress,
        apiKey: realKey,
        systemName,
        tokenName: apiKey.name,
        models: fetchedModels,
        modelLimitsEnabled: apiKey.model_limits_enabled,
        modelLimits: apiKey.model_limits,
        fallbackOrigin,
      })

      if (!astrLinkUrl) {
        toast.error(
          t('Invalid AstrLink import link. Please contact your administrator.')
        )
        return
      }

      if (typeof window === 'undefined') return

      try {
        window.open(astrLinkUrl, '_blank', 'noopener,noreferrer')
      } catch {
        window.location.href = astrLinkUrl
      }
    } finally {
      setIsOpeningAstrLink(false)
    }
  }, [
    isOpeningAstrLink,
    resolveRealKey,
    apiKey.id,
    apiKey.name,
    apiKey.group,
    apiKey.auto_groups,
    apiKey.model_limits_enabled,
    apiKey.model_limits,
    userGroup,
    serverAddress,
    systemName,
    t,
  ])

  async function openImportDialog(target: 'cc-switch' | 'magpie') {
    const realKey = await resolveRealKey(apiKey.id)
    if (!realKey) return
    setResolvedKey(realKey)
    setCurrentRow(apiKey)
    setOpen(target)
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant='outline'
              size='sm'
              className='h-7 gap-1 px-2 text-xs'
            />
          }
        >
          {t('Quick Import')}
          <ChevronDown className='size-3 opacity-60' />
        </DropdownMenuTrigger>
        <DropdownMenuContent align='start' className='w-[160px]'>
          <DropdownMenuItem
            disabled={loadingKeys[apiKey.id]}
            onClick={() => void openImportDialog('cc-switch')}
          >
            {t('CC Switch')}
            <DropdownMenuShortcut>
              <ArrowRightLeft size={14} />
            </DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={loadingKeys[apiKey.id]}
            onClick={() => void openImportDialog('magpie')}
          >
            {t('Magpie')}
            <DropdownMenuShortcut>
              <Bird size={14} />
            </DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={loadingKeys[apiKey.id] || isOpeningAstrLink}
            onClick={() => setConfirmAstrLink(true)}
          >
            {t('AstrLink')}
            <DropdownMenuShortcut>
              <ExternalLink size={14} aria-hidden='true' />
            </DropdownMenuShortcut>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={confirmAstrLink}
        onOpenChange={setConfirmAstrLink}
        title={t('AstrLink')}
        desc={t(
          'This sends your full API key to the app that handles AstrLink links on this device. Continue only if you trust that app.'
        )}
        handleConfirm={handleOpenAstrLink}
      />
    </>
  )
}
