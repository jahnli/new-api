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
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Dialog } from '@/components/dialog'
import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import { getAccessTokenScopes } from '@/features/security/api'
import { useDemoMode } from '@/hooks/use-demo-mode'
import dayjs from '@/lib/dayjs'
import { DEMO_MODE_USERNAME_MASK } from '@/lib/demo-mode'

import {
  DetailRow,
  DetailSection,
  LOG_DETAILS_DIALOG_CONTENT_CLASS_NAME,
  LOG_DETAILS_DIALOG_CONTENT_HEIGHT,
} from '../../components/dialogs/log-detail-layout'
import { LogUserIdentity } from '../../components/log-user-identity'
import type { AuditLog } from '../api'
import { auditFieldLabel, buildAuditDetails } from '../lib/audit-details'
import { AuditDetailFields } from './audit-detail-fields'
import { AuditDetailValue } from './audit-detail-value'
import { QuotaOutcomeBadge } from './quota-outcome-badge'

export function AuditLogDetailsDialog(props: { entry: AuditLog }) {
  const { t } = useTranslation()
  const demoMode = useDemoMode()
  const [open, setOpen] = useState(false)
  const scopes = useQuery({
    queryKey: ['access-token-scopes'],
    queryFn: getAccessTokenScopes,
    enabled:
      open &&
      (props.entry.action === 'access_token.generate' ||
        props.entry.action === 'access_token.update'),
    staleTime: Infinity,
  })
  const detail = buildAuditDetails(props.entry, t, {
    scopeResources: scopes.data?.resources,
  })
  const identifiers = [
    { label: t('Route'), value: props.entry.route },
    { label: t('Request ID'), value: props.entry.request_id },
    { label: t('Token identifier'), value: props.entry.token_ref },
  ].filter((field) => !!field.value)
  const hasOperation =
    detail.actor ||
    detail.target ||
    detail.authentication ||
    detail.fields.length ||
    detail.metadataUnavailable
  const hasRequest = Boolean(
    props.entry.method ||
    props.entry.status ||
    props.entry.ip ||
    props.entry.user_agent ||
    identifiers.length
  )
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title={t('Log Details')}
      description={t('View the complete details for this log entry')}
      descriptionClassName='sr-only'
      trigger={
        <Button variant='ghost' size='sm' className='h-7 px-2 font-normal'>
          {t('Details')}
        </Button>
      }
      contentClassName={LOG_DETAILS_DIALOG_CONTENT_CLASS_NAME}
      titleClassName='text-base'
      contentHeight={LOG_DETAILS_DIALOG_CONTENT_HEIGHT}
      bodyClassName='space-y-3'
    >
      <LogUserIdentity
        size='default'
        hoverEntireIdentity
        userId={props.entry.user_id}
        username={demoMode ? '' : props.entry.username}
        displayName={
          demoMode ? DEMO_MODE_USERNAME_MASK : props.entry.display_name
        }
        avatarUrl={demoMode ? undefined : props.entry.avatar_url || undefined}
        openId={demoMode ? undefined : props.entry.open_id || undefined}
        gender={props.entry.gender}
        canFetchDetails={!demoMode}
      >
        <div className='min-w-0 space-y-1.5'>
          {detail.quotaOperation ? (
            <div className='flex min-w-0 items-start gap-1.5'>
              <QuotaOutcomeBadge
                label={detail.quotaOperation.outcome.label}
                variant={detail.quotaOperation.outcome.variant}
              />
              <span className='min-w-0 text-sm leading-relaxed font-medium break-words'>
                {detail.quotaOperation.detail}
              </span>
            </div>
          ) : (
            <p className='text-sm leading-relaxed font-medium break-words'>
              {detail.summary}
            </p>
          )}
          {!detail.quotaOperation && detail.operation?.description && (
            <p className='text-muted-foreground text-sm leading-relaxed break-words'>
              {detail.operation.description}
            </p>
          )}
          <div className='flex flex-wrap items-center gap-2 text-xs'>
            <StatusBadge
              label={props.entry.success ? t('Success') : t('Failed')}
              variant={props.entry.success ? 'success' : 'danger'}
              copyable={false}
            />
            {Number.isFinite(props.entry.created_at) && (
              <span className='text-muted-foreground tabular-nums'>
                {dayjs
                  .unix(props.entry.created_at)
                  .format('YYYY-MM-DD HH:mm:ss')}
              </span>
            )}
          </div>
        </div>
      </LogUserIdentity>
      {detail.operation && (
        <DetailSection
          label={
            detail.quotaOperation
              ? t('Quota adjustment details')
              : t('Token operation details')
          }
        >
          <AuditDetailFields fields={detail.operation.fields} />
        </DetailSection>
      )}
      {hasOperation && (
        <DetailSection label={t('Operation Audit Info')}>
          <AuditDetailFields
            fields={[
              { label: t('Operator'), value: detail.actor, isUsername: true },
              { label: t('Role'), value: detail.actorRole },
              {
                label: t('Target'),
                value: detail.operation ? undefined : detail.target,
                isUsername: detail.targetIsUser,
              },
            ]}
          />
          {detail.authentication && (
            <DetailRow
              label={t('Authentication Method')}
              value={detail.authentication}
            />
          )}
          {!detail.operation && <AuditDetailFields fields={detail.fields} />}
          {detail.metadataUnavailable && (
            <p className='text-muted-foreground text-xs'>
              {t('Audit metadata is unavailable')}
            </p>
          )}
        </DetailSection>
      )}
      {hasRequest && (
        <DetailSection label={t('Request')}>
          {props.entry.method && (
            <DetailRow label={t('Method')} value={props.entry.method} mono />
          )}
          {!!props.entry.status && (
            <DetailRow label='HTTP' value={props.entry.status} mono />
          )}
          {props.entry.ip && (
            <DetailRow label='IP' value={props.entry.ip} mono />
          )}
          {props.entry.user_agent && (
            <DetailRow
              label={t('Client')}
              value={
                <AuditDetailValue
                  label={t('User Agent')}
                  value={props.entry.user_agent}
                  mono
                  copyable
                  className='w-4/5'
                />
              }
            />
          )}
          {identifiers.map((field) => (
            <DetailRow
              key={field.label}
              label={field.label}
              value={
                <AuditDetailValue
                  label={field.label}
                  value={field.value}
                  mono
                  copyable
                />
              }
            />
          ))}
        </DetailSection>
      )}
      {!!Object.keys(detail.extra).length && (
        <DetailSection label={t('Additional information')}>
          <AuditDetailFields
            fields={Object.entries(detail.extra).map(([key, value]) => ({
              label: auditFieldLabel(key, t),
              value,
            }))}
          />
        </DetailSection>
      )}
    </Dialog>
  )
}
