import i18next from 'i18next'
import { useCallback, useState } from 'react'
import { toast } from 'sonner'

import { useStatus } from '@/hooks/use-status'

/**
 * Hook for managing Turnstile verification
 */
export function useTurnstile() {
  const { status } = useStatus()
  const [turnstileToken, setTurnstileToken] = useState('')
  const [turnstileWidgetKey, setTurnstileWidgetKey] = useState(0)
  const clearToken = useCallback(() => setTurnstileToken(''), [])

  const isTurnstileEnabled =
    status?.turnstile_check ?? status?.data?.turnstile_check ?? false
  const siteKey =
    status?.turnstile_site_key ?? status?.data?.turnstile_site_key ?? ''
  const turnstileReady =
    !isTurnstileEnabled || Boolean(siteKey && turnstileToken)

  // Siteverify can consume the token even when the operation that follows fails.
  const consumeTurnstileToken = (): string | null => {
    if (!isTurnstileEnabled) return ''
    if (!turnstileReady) {
      toast.info(
        i18next.t('Please wait a moment, human check is initializing...')
      )
      return null
    }
    clearToken()
    setTurnstileWidgetKey((current) => current + 1)
    return turnstileToken
  }

  return {
    isTurnstileEnabled,
    turnstileReady,
    turnstileWidgetKey,
    turnstileProps: {
      siteKey,
      onVerify: setTurnstileToken,
      onExpire: clearToken,
    },
    consumeTurnstileToken,
  }
}
