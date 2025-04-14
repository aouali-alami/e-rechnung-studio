import { useQuery } from '@apollo/client';
import { AlertTriangle, FilePlus2, Inbox } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { InvoiceStatusBadge, ProcessingBadge } from '../components/ui/status';
import {
  Button,
  EmptyState,
  ErrorNotice,
  LinkButton,
  PageHeader,
  Panel,
  Skeleton,
} from '../components/ui/primitives';
import { graphql } from '../gql';
import { useAuth } from '../lib/auth';
import { formatDate, formatMoney } from '../lib/format';
import { useLocale } from '../lib/i18n';

const DASHBOARD = graphql(`
  query Dashboard {
    dashboard {
      openAmount {
        amount
        currency
      }
      openCount
      overdueAmount {
        amount
        currency
      }
      overdueCount
      countsByStatus {
        status
        count
      }
      onboarded
      recentReceived {
        id
        supplierName
        invoiceNumber
        originalFileName
        status
        receivedAt
        totals {
          totalWithVat {
            amount
            currency
          }
        }
      }
      validationProblems {
        documentId
        format
        status
        reason
        invoiceId
        receivedInvoiceId
        label
        updatedAt
      }
    }
  }
`);

export function DashboardPage() {
  const { t } = useTranslation();
  const locale = useLocale();
  const { canWrite, session } = useAuth();
  const { data, loading, error, refetch } = useQuery(DASHBOARD);

  if (error)
    return (
      <ErrorNotice
        title={t('errors.loadFailed')}
        action={<Button onClick={() => void refetch()}>{t('common.retry')}</Button>}
      />
    );
  const dashboard = data?.dashboard;
  const greeting = session?.user.name.split(' ')[0];

  return (
    <>
      <PageHeader
        title={t('dashboard.title', { name: greeting })}
        actions={
          canWrite && (
            <LinkButton
              to="/invoices/new"
              variant="primary"
              icon={<FilePlus2 className="h-4 w-4" aria-hidden />}
            >
              {t('invoices.new')}
            </LinkButton>
          )
        }
      />
      {dashboard && !dashboard.onboarded && canWrite && (
        <div className="mb-6 rounded-md border border-accent/30 bg-accent-soft px-5 py-4">
          <p className="font-medium">{t('dashboard.setupTitle')}</p>
          <p className="mt-1 text-sm text-ink/80">{t('dashboard.setupText')}</p>
          <Link
            to="/onboarding"
            className="mt-3 inline-block text-sm font-medium text-accent underline-offset-2 hover:underline"
          >
            {t('dashboard.setupAction')}
          </Link>
        </div>
      )}

      <section aria-label={t('dashboard.figures')} className="grid gap-4 sm:grid-cols-2">
        <Figure
          label={t('dashboard.open')}
          value={
            dashboard
              ? formatMoney(dashboard.openAmount.amount, dashboard.openAmount.currency, locale)
              : null
          }
          note={dashboard && t('dashboard.invoiceCount', { count: dashboard.openCount })}
          to="/invoices?status=FINALIZED"
        />
        <Figure
          label={t('dashboard.overdue')}
          value={
            dashboard
              ? formatMoney(
                  dashboard.overdueAmount.amount,
                  dashboard.overdueAmount.currency,
                  locale,
                )
              : null
          }
          note={dashboard && t('dashboard.invoiceCount', { count: dashboard.overdueCount })}
          tone={dashboard && dashboard.overdueCount > 0 ? 'invalid' : undefined}
          to="/invoices?status=SENT"
        />
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_1fr]">
        <Panel title={t('dashboard.byStatus')}>
          {loading && !dashboard ? (
            <Skeleton className="h-36 w-full" />
          ) : (
            <ul className="divide-y divide-rule">
              {dashboard?.countsByStatus.map((entry) => (
                <li key={entry.status}>
                  <Link
                    to={`/invoices?status=${entry.status}`}
                    className="flex items-center justify-between py-2.5 hover:text-accent"
                  >
                    <InvoiceStatusBadge status={entry.status} />
                    <span className="num font-medium">{entry.count}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title={t('dashboard.needsAttention')}>
          {loading && !dashboard ? (
            <Skeleton className="h-36 w-full" />
          ) : dashboard?.validationProblems.length ? (
            <ul className="divide-y divide-rule">
              {dashboard.validationProblems.map((problem) => (
                <li key={problem.documentId} className="flex items-start gap-3 py-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-invalid" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <Link
                      to={
                        problem.invoiceId
                          ? `/invoices/${problem.invoiceId}`
                          : `/received/${problem.receivedInvoiceId}`
                      }
                      className="font-medium hover:text-accent"
                    >
                      {problem.label ?? t('common.unknown')}
                    </Link>
                    <p className="text-sm text-muted">
                      {t(`format.${problem.format}`)},{' '}
                      {problem.reason ?? t(`status.processing.${problem.status}`)}
                    </p>
                  </div>
                  <ProcessingBadge status={problem.status} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-6 text-center text-muted">{t('dashboard.noProblems')}</p>
          )}
        </Panel>
      </div>

      <Panel
        className="mt-6"
        title={t('dashboard.recentReceived')}
        actions={
          <Link to="/received" className="text-sm font-medium text-accent hover:underline">
            {t('dashboard.allReceived')}
          </Link>
        }
      >
        {loading && !dashboard ? (
          <Skeleton className="h-28 w-full" />
        ) : dashboard?.recentReceived.length ? (
          <ul className="divide-y divide-rule">
            {dashboard.recentReceived.map((received) => (
              <li key={received.id}>
                <Link
                  to={`/received/${received.id}`}
                  className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-0.5 py-2.5 hover:text-accent sm:grid-cols-[1fr_8rem_8rem_7rem]"
                >
                  <span className="min-w-0 truncate font-medium">
                    {received.supplierName ?? received.originalFileName}
                  </span>
                  <span className="hidden text-sm text-muted sm:block">
                    {formatDate(received.receivedAt, locale)}
                  </span>
                  <span className="num text-right">
                    {received.totals
                      ? formatMoney(
                          received.totals.totalWithVat.amount,
                          received.totals.totalWithVat.currency,
                          locale,
                        )
                      : '–'}
                  </span>
                  <span className="col-span-2 sm:col-span-1 sm:text-right">
                    <ProcessingBadge status={received.status} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={<Inbox className="h-8 w-8" aria-hidden />}
            title={t('dashboard.noReceived')}
            text={t('dashboard.noReceivedText')}
            action={
              <Link to="/received" className="font-medium text-accent hover:underline">
                {t('dashboard.uploadReceived')}
              </Link>
            }
          />
        )}
      </Panel>
    </>
  );
}

function Figure({
  label,
  value,
  note,
  tone,
  to,
}: {
  label: string;
  value: string | null;
  note?: string | null;
  tone?: 'invalid';
  to: string;
}) {
  return (
    <Link
      to={to}
      className="group rounded-md border border-rule bg-surface px-5 py-4 hover:border-accent/50"
    >
      <p className="text-sm text-muted">{label}</p>
      {value === null ? (
        <Skeleton className="mt-2 h-9 w-40" />
      ) : (
        <p
          className={`num mt-1 text-3xl font-semibold tracking-tight ${tone === 'invalid' ? 'text-invalid' : ''}`}
        >
          {value}
        </p>
      )}
      {note && <p className="mt-1 text-sm text-muted">{note}</p>}
    </Link>
  );
}
