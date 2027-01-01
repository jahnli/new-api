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
import { useId, useState, type ComponentProps, type Ref } from 'react'
import { useTranslation } from 'react-i18next'

import { Input } from '@/components/ui/input'
import { InputGroupInput } from '@/components/ui/input-group'
import { formatPricingNumber } from '@/features/system-settings/models/pricing-format'
import { useDemoMode } from '@/hooks/use-demo-mode'
import { DEMO_MODE_MASK } from '@/lib/demo-mode'

import { USD_PRICING_CURRENCY, type PricingCurrency } from './currency'

type PricingAmountInputProps = Omit<
  ComponentProps<'input'>,
  'value' | 'onChange' | 'type'
> & {
  value: string | number
  onChange: (usd: string) => void
  currency?: PricingCurrency
  grouped?: boolean
}

function setAmountRef(
  ref: Ref<HTMLInputElement> | undefined,
  element: HTMLInputElement | null
) {
  if (typeof ref === 'function') return ref(element)
  if (ref) ref.current = element
}

/** The parent owns USD; only this input owns the uncommitted display string. */
export function PricingAmountInput({
  value,
  onChange,
  currency = USD_PRICING_CURRENCY,
  grouped,
  ...props
}: PricingAmountInputProps) {
  const { t } = useTranslation()
  const demoMode = useDemoMode()
  const errorId = useId()
  const source = String(value)
  const [draft, setDraft] = useState<{
    text: string
    source: string
    rate: number
  } | null>(null)
  const Control = grouped ? InputGroupInput : Input
  if (demoMode) {
    return (
      <Control
        id={props.id}
        aria-label={props['aria-label']}
        aria-describedby={props['aria-describedby']}
        className={props.className}
        value={DEMO_MODE_MASK}
        disabled
      />
    )
  }
  const displayAmount = Number(value) * currency.exchangeRate
  let displayed = ''
  if (value !== '') {
    displayed = String(displayAmount)
    if (Number.isFinite(displayAmount)) {
      displayed = Number(formatPricingNumber(displayAmount)).toLocaleString(
        'en-US',
        {
          useGrouping: false,
          maximumFractionDigits: 12,
        }
      )
    }
  }
  const text =
    draft?.source === source && draft.rate === currency.exchangeRate
      ? draft.text
      : displayed
  const amount = text === '' || text === '.' ? 0 : Number(text)
  const usd = amount / currency.exchangeRate
  const invalid =
    !Number.isFinite(amount) ||
    amount < 0 ||
    !Number.isFinite(usd) ||
    !Number.isFinite(displayAmount)
  const error = invalid
    ? t('The converted price must be a finite, non-negative number.')
    : ''

  return (
    <>
      <Control
        {...props}
        ref={(element) => {
          element?.setCustomValidity(error)
          return setAmountRef(props.ref, element)
        }}
        data-pricing-amount=''
        type='text'
        inputMode='decimal'
        value={text}
        aria-invalid={invalid || props['aria-invalid'] || undefined}
        aria-describedby={
          [props['aria-describedby'], invalid ? errorId : '']
            .filter(Boolean)
            .join(' ') || undefined
        }
        onChange={(event) => {
          const next = event.target.value
          if (!/^(\d+(\.\d*)?|\.\d*)?$/.test(next)) return
          const nextAmount = next === '.' || next === '' ? 0 : Number(next)
          const nextUSD = nextAmount / currency.exchangeRate
          if (!Number.isFinite(nextUSD) || !Number.isFinite(nextAmount)) {
            setDraft({ text: next, source, rate: currency.exchangeRate })
            return
          }
          // Keep the full USD precision; display rounding would change the
          // saved price when it is converted back to the selected currency.
          const canonical = next === '' || next === '.' ? '' : String(nextUSD)
          const nextSource =
            typeof value === 'number' ? String(Number(canonical)) : canonical
          setDraft({
            text: next,
            source: nextSource,
            rate: currency.exchangeRate,
          })
          if (nextSource !== source) onChange(canonical)
        }}
        onFocus={(event) => {
          props.onFocus?.(event)
          if (Number(event.currentTarget.value) === 0) {
            event.currentTarget.select()
          }
        }}
      />
      {invalid && (
        <span
          id={errorId}
          role='alert'
          data-pricing-error=''
          className={
            grouped
              ? 'text-destructive order-[10000] w-full px-2.5 pb-1 text-xs'
              : 'text-destructive block text-xs'
          }
        >
          {error}
        </span>
      )}
    </>
  )
}
