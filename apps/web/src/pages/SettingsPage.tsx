import { useMutation, useQuery } from '@apollo/client';
import * as Tabs from '@radix-ui/react-tabs';
import { WEBHOOK_EVENTS } from '@erechnung/shared';
import { Copy, KeyRound, Plus, Trash2, Webhook } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { OrganizationForm } from '../components/OrganizationForm';
import { ConfirmDialog, Dialog } from '../components/ui/dialog';
import {
  Button,
  Checkbox,
  EmptyState,
  ErrorNotice,
  Field,
  Input,
  PageHeader,
  Panel,
  Select,
  Skeleton,
} from '../components/ui/primitives';
import { graphql } from '../gql';
import type { MemberRole } from '../gql/graphql';
import { useAuth } from '../lib/auth';
import { formatDate, formatDateTime } from '../lib/format';
import { useLocale } from '../lib/i18n';

const TABS = ['organization', 'members', 'api-keys', 'webhooks'] as const;

export function SettingsPage() {
  const { t } = useTranslation();
  const { isOwner } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = TABS.includes(params.get('tab') as (typeof TABS)[number])
    ? (params.get('tab') as string)
    : 'organization';
  const visible = isOwner ? TABS : (['organization', 'members'] as const);

  return (
    <>
      <PageHeader title={t('settings.title')} />
      <Tabs.Root
        value={tab}
        onValueChange={(value) => setParams({ tab: value }, { replace: true })}
      >
        <Tabs.List
          aria-label={t('settings.title')}
          className="mb-6 flex flex-wrap gap-1 border-b border-rule"
        >
          {visible.map((value) => (
            <Tabs.Trigger
              key={value}
              value={value}
              className="-mb-px border-b-2 border-transparent px-3 py-2 text-sm text-muted hover:text-ink data-[state=active]:border-accent data-[state=active]:font-medium data-[state=active]:text-ink"
            >
              {t(`settings.tabs.${value}`)}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
        <Tabs.Content value="organization">
          <OrganizationForm />
        </Tabs.Content>
        <Tabs.Content value="members">
          <MembersSettings />
        </Tabs.Content>
        {isOwner && (
          <>
            <Tabs.Content value="api-keys">
              <ApiKeysSettings />
            </Tabs.Content>
            <Tabs.Content value="webhooks">
              <WebhooksSettings />
            </Tabs.Content>
          </>
        )}
      </Tabs.Root>
    </>
  );
}

function CopyField({ value, label }: { value: string; label: string }) {
  const { t } = useTranslation();
  return (
    <div>
      <p className="mb-1.5 text-sm font-medium">{label}</p>
      <div className="flex gap-2">
        <Input
          readOnly
          value={value}
          onFocus={(event) => event.target.select()}
          aria-label={label}
          className="text-sm"
        />
        <Button
          icon={<Copy className="h-4 w-4" aria-hidden />}
          aria-label={t('common.copy')}
          onClick={() => {
            void navigator.clipboard.writeText(value);
            toast.success(t('common.copied'));
          }}
        />
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ members

const MEMBERS = graphql(`
  query Members {
    organization {
      id
      members {
        id
        role
        userId
        email
        name
        createdAt
      }
      invitations {
        id
        email
        role
        expiresAt
      }
    }
  }
`);
const INVITE = graphql(`
  mutation Invite($email: String!, $role: MemberRole!) {
    inviteMember(email: $email, role: $role) {
      id
      email
      role
      acceptUrl
      expiresAt
    }
  }
`);
const CHANGE_ROLE = graphql(`
  mutation ChangeRole($memberId: ID!, $role: MemberRole!) {
    changeMemberRole(memberId: $memberId, role: $role) {
      id
      role
    }
  }
`);

const ROLES: MemberRole[] = ['OWNER', 'ACCOUNTANT', 'VIEWER'];

function MembersSettings() {
  const { t } = useTranslation();
  const locale = useLocale();
  const { isOwner, session } = useAuth();
  const { data, loading, error, refetch } = useQuery(MEMBERS);
  const [invite, inviting] = useMutation(INVITE);
  const [changeRole] = useMutation(CHANGE_ROLE);
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<MemberRole>('ACCOUNTANT');
  const [link, setLink] = useState<string | null>(null);

  if (error) return <ErrorNotice title={t('errors.loadFailed')} />;
  if (loading && !data) return <Skeleton className="h-48 w-full" />;

  return (
    <div className="space-y-6">
      <Panel
        title={t('members.title')}
        actions={
          isOwner && (
            <Button
              size="sm"
              icon={<Plus className="h-4 w-4" aria-hidden />}
              onClick={() => {
                setOpen(true);
                setLink(null);
                setEmail('');
              }}
            >
              {t('members.invite')}
            </Button>
          )
        }
      >
        <p className="mb-4 max-w-prose text-sm text-muted">{t('members.rolesText')}</p>
        <ul className="divide-y divide-rule">
          {data?.organization.members.map((member) => (
            <li key={member.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <p className="font-medium">{member.name}</p>
                <p className="text-sm text-muted">{member.email}</p>
              </div>
              {isOwner && member.userId !== session?.user.id ? (
                <Select
                  aria-label={t('members.roleOf', { name: member.name })}
                  className="w-48"
                  value={member.role}
                  onChange={async (event) => {
                    try {
                      await changeRole({
                        variables: { memberId: member.id, role: event.target.value as MemberRole },
                      });
                      toast.success(t('members.roleChanged'));
                    } catch (cause) {
                      toast.error((cause as Error).message);
                      void refetch();
                    }
                  }}
                >
                  {ROLES.map((value) => (
                    <option key={value} value={value}>
                      {t(`roles.${value}`)}
                    </option>
                  ))}
                </Select>
              ) : (
                <span className="text-sm">{t(`roles.${member.role}`)}</span>
              )}
            </li>
          ))}
        </ul>
      </Panel>
      {isOwner && (data?.organization.invitations.length ?? 0) > 0 && (
        <Panel title={t('members.pending')}>
          <ul className="divide-y divide-rule text-sm">
            {data?.organization.invitations.map((invitation) => (
              <li key={invitation.id} className="flex justify-between gap-3 py-2.5">
                <span>
                  {invitation.email}, {t(`roles.${invitation.role}`)}
                </span>
                <span className="text-muted">
                  {t('members.expires', { date: formatDate(invitation.expiresAt, locale) })}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={t('members.invite')}
        description={link ? t('members.linkText') : t('members.inviteText')}
        footer={
          link ? (
            <Button variant="primary" onClick={() => setOpen(false)}>
              {t('common.done')}
            </Button>
          ) : (
            <>
              <Button onClick={() => setOpen(false)}>{t('common.cancel')}</Button>
              <Button
                variant="primary"
                loading={inviting.loading}
                onClick={async () => {
                  try {
                    const result = await invite({ variables: { email, role } });
                    setLink(result.data?.inviteMember.acceptUrl ?? null);
                    void refetch();
                  } catch (cause) {
                    toast.error((cause as Error).message);
                  }
                }}
              >
                {t('members.createLink')}
              </Button>
            </>
          )
        }
      >
        {link ? (
          <CopyField value={link} label={t('members.link')} />
        ) : (
          <div className="grid gap-4">
            <Field label={t('auth.email')} required>
              {(props) => (
                <Input
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  {...props}
                />
              )}
            </Field>
            <Field label={t('members.role')}>
              {(props) => (
                <Select
                  value={role}
                  onChange={(event) => setRole(event.target.value as MemberRole)}
                  {...props}
                >
                  {ROLES.map((value) => (
                    <option key={value} value={value}>
                      {t(`roles.${value}`)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
        )}
      </Dialog>
    </div>
  );
}

// ------------------------------------------------------------------ API keys

const API_KEYS = graphql(`
  query ApiKeys {
    apiKeys {
      id
      name
      prefix
      lastUsedAt
      revokedAt
      createdAt
    }
  }
`);
const CREATE_KEY = graphql(`
  mutation CreateKey($name: String!) {
    createApiKey(name: $name) {
      secret
      apiKey {
        id
        name
        prefix
        createdAt
        lastUsedAt
        revokedAt
      }
    }
  }
`);
const REVOKE_KEY = graphql(`
  mutation RevokeKey($id: ID!) {
    revokeApiKey(id: $id) {
      id
      revokedAt
    }
  }
`);

function ApiKeysSettings() {
  const { t } = useTranslation();
  const locale = useLocale();
  const { data, loading, refetch } = useQuery(API_KEYS);
  const [create, creating] = useMutation(CREATE_KEY);
  const [revoke, revoking] = useMutation(REVOKE_KEY);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [secret, setSecret] = useState<string | null>(null);
  const [toRevoke, setToRevoke] = useState<string | null>(null);

  return (
    <Panel
      title={t('apiKeys.title')}
      actions={
        <Button
          size="sm"
          icon={<Plus className="h-4 w-4" aria-hidden />}
          onClick={() => {
            setOpen(true);
            setSecret(null);
            setName('');
          }}
        >
          {t('apiKeys.create')}
        </Button>
      }
    >
      <p className="mb-4 max-w-prose text-sm text-muted">
        {t('apiKeys.intro')}{' '}
        <a className="text-accent hover:underline" href="/docs" target="_blank" rel="noreferrer">
          {t('apiKeys.docs')}
        </a>
      </p>
      {loading && !data ? (
        <Skeleton className="h-24 w-full" />
      ) : data?.apiKeys.length === 0 ? (
        <EmptyState
          icon={<KeyRound className="h-8 w-8" aria-hidden />}
          title={t('apiKeys.empty')}
          text={t('apiKeys.emptyText')}
        />
      ) : (
        <ul className="divide-y divide-rule">
          {data?.apiKeys.map((key) => (
            <li key={key.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <p className="font-medium">{key.name}</p>
                <p className="text-sm text-muted">
                  ers_live_{key.prefix}_…,{' '}
                  {key.revokedAt
                    ? t('apiKeys.revokedOn', { date: formatDate(key.revokedAt, locale) })
                    : key.lastUsedAt
                      ? t('apiKeys.lastUsed', { date: formatDateTime(key.lastUsedAt, locale) })
                      : t('apiKeys.neverUsed')}
                </p>
              </div>
              {!key.revokedAt && (
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<Trash2 className="h-4 w-4" aria-hidden />}
                  onClick={() => setToRevoke(key.id)}
                >
                  {t('apiKeys.revoke')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={t('apiKeys.create')}
        description={secret ? t('apiKeys.shownOnce') : t('apiKeys.createText')}
        footer={
          secret ? (
            <Button variant="primary" onClick={() => setOpen(false)}>
              {t('common.done')}
            </Button>
          ) : (
            <>
              <Button onClick={() => setOpen(false)}>{t('common.cancel')}</Button>
              <Button
                variant="primary"
                loading={creating.loading}
                disabled={!name.trim()}
                onClick={async () => {
                  const result = await create({ variables: { name } });
                  setSecret(result.data?.createApiKey.secret ?? null);
                  void refetch();
                }}
              >
                {t('apiKeys.create')}
              </Button>
            </>
          )
        }
      >
        {secret ? (
          <CopyField value={secret} label={t('apiKeys.key')} />
        ) : (
          <Field label={t('apiKeys.name')} hint={t('apiKeys.nameHint')}>
            {(props) => (
              <Input value={name} onChange={(event) => setName(event.target.value)} {...props} />
            )}
          </Field>
        )}
      </Dialog>
      <ConfirmDialog
        open={Boolean(toRevoke)}
        onOpenChange={(value) => !value && setToRevoke(null)}
        title={t('apiKeys.revokeTitle')}
        text={t('apiKeys.revokeText')}
        confirmLabel={t('apiKeys.revoke')}
        danger
        loading={revoking.loading}
        onConfirm={async () => {
          if (toRevoke) await revoke({ variables: { id: toRevoke } });
          setToRevoke(null);
          toast.success(t('apiKeys.revoked'));
        }}
      />
    </Panel>
  );
}

// ------------------------------------------------------------------ webhooks

const WEBHOOKS = graphql(`
  query Webhooks {
    webhooks {
      id
      url
      events
      active
      createdAt
      deliveries(first: 10) {
        id
        eventType
        status
        attempts
        responseStatus
        error
        createdAt
        deliveredAt
      }
    }
  }
`);
const CREATE_WEBHOOK = graphql(`
  mutation CreateWebhook($input: WebhookInput!) {
    createWebhook(input: $input) {
      secret
      webhook {
        id
      }
    }
  }
`);
const DELETE_WEBHOOK = graphql(`
  mutation DeleteWebhook($id: ID!) {
    deleteWebhook(id: $id)
  }
`);

function WebhooksSettings() {
  const { t } = useTranslation();
  const locale = useLocale();
  const { data, loading, refetch } = useQuery(WEBHOOKS, { pollInterval: 15000 });
  const [create, creating] = useMutation(CREATE_WEBHOOK);
  const [remove] = useMutation(DELETE_WEBHOOK);
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [events, setEvents] = useState<string[]>([...WEBHOOK_EVENTS]);
  const [secret, setSecret] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<string | null>(null);

  return (
    <div className="space-y-6">
      <Panel
        title={t('webhooks.title')}
        actions={
          <Button
            size="sm"
            icon={<Plus className="h-4 w-4" aria-hidden />}
            onClick={() => {
              setOpen(true);
              setSecret(null);
              setUrl('');
            }}
          >
            {t('webhooks.create')}
          </Button>
        }
      >
        <p className="max-w-prose text-sm text-muted">{t('webhooks.intro')}</p>
        {loading && !data ? (
          <Skeleton className="mt-4 h-24 w-full" />
        ) : data?.webhooks.length === 0 ? (
          <EmptyState
            icon={<Webhook className="h-8 w-8" aria-hidden />}
            title={t('webhooks.empty')}
            text={t('webhooks.emptyText')}
          />
        ) : (
          <ul className="mt-4 space-y-6">
            {data?.webhooks.map((hook) => (
              <li key={hook.id} className="rounded-md border border-rule">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-rule px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{hook.url}</p>
                    <p className="text-sm text-muted">
                      {hook.events.map((event) => t(`webhooks.events.${event}`)).join(', ')}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Trash2 className="h-4 w-4" aria-hidden />}
                    onClick={() => setToDelete(hook.id)}
                  >
                    {t('webhooks.delete')}
                  </Button>
                </div>
                <div className="px-4 py-3">
                  <p className="mb-2 text-sm font-medium">{t('webhooks.deliveries')}</p>
                  {hook.deliveries.length === 0 ? (
                    <p className="text-sm text-muted">{t('webhooks.noDeliveries')}</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[32rem] text-left text-sm">
                        <thead className="text-muted">
                          <tr>
                            <th scope="col" className="py-1.5 pr-3 font-medium">
                              {t('webhooks.event')}
                            </th>
                            <th scope="col" className="py-1.5 pr-3 font-medium">
                              {t('webhooks.status')}
                            </th>
                            <th scope="col" className="py-1.5 pr-3 font-medium">
                              {t('webhooks.attempts')}
                            </th>
                            <th scope="col" className="py-1.5 font-medium">
                              {t('webhooks.time')}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-rule">
                          {hook.deliveries.map((delivery) => (
                            <tr key={delivery.id}>
                              <td className="py-1.5 pr-3">
                                {t(`webhooks.events.${delivery.eventType}`)}
                              </td>
                              <td
                                className={`py-1.5 pr-3 ${delivery.status === 'DELIVERED' ? 'text-valid' : delivery.status === 'FAILED' ? 'text-invalid' : 'text-pending'}`}
                              >
                                {t(`webhooks.deliveryStatus.${delivery.status}`)}
                                {delivery.responseStatus
                                  ? ` (HTTP ${delivery.responseStatus})`
                                  : delivery.error
                                    ? ` (${delivery.error})`
                                    : ''}
                              </td>
                              <td className="num py-1.5 pr-3">{delivery.attempts}</td>
                              <td className="num py-1.5">
                                {formatDateTime(delivery.createdAt, locale)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title={t('webhooks.verifyTitle')}>
        <p className="max-w-prose text-sm text-muted">{t('webhooks.verifyText')}</p>
        <pre className="mt-3 overflow-x-auto rounded bg-sunken p-3 text-xs">{`X-Signature: t=<unix-seconds>,v1=<hex>
v1 = HMAC_SHA256(secret, "<t>.<raw request body>")`}</pre>
      </Panel>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={t('webhooks.create')}
        description={secret ? t('webhooks.secretOnce') : undefined}
        footer={
          secret ? (
            <Button variant="primary" onClick={() => setOpen(false)}>
              {t('common.done')}
            </Button>
          ) : (
            <>
              <Button onClick={() => setOpen(false)}>{t('common.cancel')}</Button>
              <Button
                variant="primary"
                loading={creating.loading}
                disabled={!url || events.length === 0}
                onClick={async () => {
                  try {
                    const result = await create({ variables: { input: { url, events } } });
                    setSecret(result.data?.createWebhook.secret ?? null);
                    void refetch();
                  } catch (cause) {
                    toast.error((cause as Error).message);
                  }
                }}
              >
                {t('webhooks.create')}
              </Button>
            </>
          )
        }
      >
        {secret ? (
          <CopyField value={secret} label={t('webhooks.secret')} />
        ) : (
          <div className="grid gap-4">
            <Field label={t('webhooks.url')} hint={t('webhooks.urlHint')} required>
              {(props) => (
                <Input
                  type="url"
                  placeholder="https://"
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                  {...props}
                />
              )}
            </Field>
            <fieldset>
              <legend className="mb-2 text-sm font-medium">{t('webhooks.eventsLabel')}</legend>
              <div className="space-y-2">
                {WEBHOOK_EVENTS.map((event) => (
                  <Checkbox
                    key={event}
                    label={t(`webhooks.events.${event}`)}
                    checked={events.includes(event)}
                    onChange={(change) =>
                      setEvents(
                        change.target.checked
                          ? [...events, event]
                          : events.filter((value) => value !== event),
                      )
                    }
                  />
                ))}
              </div>
            </fieldset>
          </div>
        )}
      </Dialog>
      <ConfirmDialog
        open={Boolean(toDelete)}
        onOpenChange={(value) => !value && setToDelete(null)}
        title={t('webhooks.deleteTitle')}
        text={t('webhooks.deleteText')}
        confirmLabel={t('webhooks.delete')}
        danger
        onConfirm={async () => {
          if (toDelete) await remove({ variables: { id: toDelete } });
          setToDelete(null);
          void refetch();
        }}
      />
    </div>
  );
}
