import { useId } from 'react'
import { useTranslation } from 'react-i18next'

import { Field, FieldLabel } from '@/components/ui/field'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

import type { HarnessProtocol } from '../../lib/provider-import'

export function HarnessProtocolField(props: {
  hideChatCompletions?: boolean
  value: HarnessProtocol
  onChange: (value: HarnessProtocol) => void
}) {
  const { t } = useTranslation()
  const id = useId()
  const options = [
    { value: 'responses', label: t('OpenAI Responses') },
    { value: 'chat', label: 'OpenAI Chat Completions' },
    { value: 'anthropic', label: t('Anthropic Messages') },
  ] as const
  const items = props.hideChatCompletions
    ? options.filter((option) => option.value !== 'chat')
    : options

  return (
    <Field>
      <FieldLabel htmlFor={id}>{t('API protocol')}</FieldLabel>
      <Select<HarnessProtocol>
        items={items}
        value={props.value}
        onValueChange={(value) => {
          if (value) props.onChange(value)
        }}
      >
        <SelectTrigger id={id} className='w-full'>
          <SelectValue />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          <SelectGroup>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  )
}
