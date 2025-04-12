import { useQuery, useSubscription } from '@apollo/client';
import type { Invoice as CanonicalInvoice } from '@erechnung/einvoice';
import * as Tabs from '@radix-ui/react-tabs';
import { Download, Inbox } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { FileDrop } from '../components/FileDrop';
import { InvoiceDocument } from '../components/invoice/InvoiceDocument';
import { ValidationReportView } from '../components/invoice/ValidationReportView';
import { ValidationSeal } from '../components/invoice/ValidationSeal';
import {
  Button,
  EmptyState,
  ErrorNotice,
  PageHeader,
  Panel,
  Skeleton,
  TableSkeleton,
} from '../components/ui/primitives';
import { ProcessingBadge } from '../components/ui/status';
import { graphql } from '../gql';
import { useAuth } from '../lib/auth';
import { formatDate, formatDateTime, formatMoney } from '../lib/format';
import { useLocale } from '../lib/i18n';
import { apiFetch, problemOf } from '../lib/session';

const RECEIVED = graphql(`
  query ReceivedInvoices($first: Int, $after: String) {
    receivedInvoices(first: $first, after: $after) {
      totalCount
      pageInfo {
        hasNextPage
        endCursor
      }
      edges {
        node {
          id
          originalFileName
          supplierName
          invoiceNumber
          issueDate
          dueDate
          status
          detectedFormat
          receivedAt
          source
          totals {
            totalWithVat {
              amount
              currency
            }
          }
        }
      }
    }
  }
`);

const INVOICE_RECEIVED = graphql(`
  subscription InvoiceReceived {
    invoiceReceived {
      id
      status
    }
  }
`);

export function ReceivedListPage() {
  const { t } = useTranslation();
  const locale = useLocale();
  const navigate = useNavigate();
  const { canWrite } = useAuth();
  const [busy, setBusy] = useState(false);
  const { data, loading, error, refetch, fetchMore } = useQuery(RECEIVED, {
    variables: { first: 25 },
  });
  useSubscription(INVOICE_RECEIVED, { onData: () => void refetch() });

  const upload = async (files: File[]) => {
    setBusy(true);
    let ok = 0;
    for (const file of files) {
      const body = new FormData();
      body.append('file', file);
      const response = await apiFetch('/v1/received', { method: 'POST', body });
      if (response.ok) ok += 1;
      else
        toast.error(
          t('received.uploadFailed', {
            file: file.name,
            reason: (await problemOf(response)).message,
          }),
        );
    }
    setBusy(false);
    if (ok) toast.success(t('received.uploaded', { count: ok }));
    void refetch();
  };

  const connection = data?.receivedInvoices;
  return (
    <>
      <PageHeader title={t('received.title')} description={t('received.intro')} />
      {canWrite && (
        <div className="mb-6">
          <FileDrop onFiles={(files) => void upload(files)} busy={busy} />
        </div>
      )}
      <div className="overflow-hidden rounded-md border border-rule bg-surface">
        {error ? (
          <div className="p-5">
            <ErrorNotice title={t('errors.loadFailed')} />
          </div>
        ) : !connection && loading ? (
          <TableSkeleton />
        ) : connection?.edges.length === 0 ? (
          <EmptyState
            icon={<Inbox className="h-8 w-8" aria-hidden />}
            title={t('received.empty')}
            text={t('received.emptyText')}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[46rem] text-left">
              <caption className="sr-only">{t('received.title')}</caption>
              <thead className="border-b border-rule bg-sunken/60 text-sm text-muted">
                <tr>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    {t('received.supplier')}
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    {t('received.number')}
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    {t('received.format')}
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    {t('received.receivedAt')}
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right font-medium">
                    {t('received.amount')}
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    {t('received.validation')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule">
                {connection?.edges.map(({ node }) => (
                  <tr
                    key={node.id}
                    className="cursor-pointer hover:bg-sunken/50"
                    onClick={() => navigate(`/received/${node.id}`)}
                  >
                    <td className="max-w-[16rem] px-4 py-3">
                      <Link
                        to={`/received/${node.id}`}
                        onClick={(event) => event.stopPropagation()}
                        className="block truncate font-medium hover:text-accent"
                      >
                        {node.supplierName ?? node.originalFileName}
                      </Link>
                      {node.supplierName && (
                        <span className="block truncate text-xs text-muted">
                          {node.originalFileName}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">{node.invoiceNumber ?? '–'}</td>
                    <td className="px-4 py-3 text-sm">
                      {node.detectedFormat ? t(`format.${node.detectedFormat}`) : '–'}
                    </td>
                    <td className="num whitespace-nowrap px-4 py-3 text-sm">
                      {formatDate(node.receivedAt, locale)}
                    </td>
                    <td className="num whitespace-nowrap px-4 py-3 text-right">
                      {node.totals
                        ? formatMoney(
                            node.totals.totalWithVat.amount,
                            node.totals.totalWithVat.currency,
                            locale,
                          )
                        : '–'}
                    </td>
                    <td className="px-4 py-3">
                      <ProcessingBadge status={node.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {connection?.pageInfo.hasNextPage && (
        <div className="mt-4 flex justify-center">
          <Button
            onClick={() =>
              void fetchMore({
                variables: { after: connection.pageInfo.endCursor },
                updateQuery: (previous, { fetchMoreResult }) => ({
                  receivedInvoices: {
                    ...fetchMoreResult.receivedInvoices,
                    edges: [
                      ...previous.receivedInvoices.edges,
                      ...fetchMoreResult.receivedInvoices.edges,
                    ],
                  },
                }),
              })
            }
          >
            {t('common.loadMore')}
          </Button>
        </div>
      )}
    </>
  );
}

const RECEIVED_DETAIL = graphql(`
  query ReceivedInvoiceDetail($id: ID!) {
    receivedInvoice(id: $id) {
      id
      originalFileName
      supplierName
      invoiceNumber
      issueDate
      dueDate
      status
      detectedFormat
      syntax
      receivedAt
      source
      failureReason
      iban
      downloadUrl
      parsed
      totals {
        totalWithVat {
          amount
          currency
        }
        amountDue {
          amount
          currency
        }
        vatTotal {
          amount
          currency
        }
      }
      validation {
        valid
        scenario
        errors {
          ruleId
          severity
          field
          message
          hint
          technicalMessage
        }
        warnings {
          ruleId
          severity
          field
          message
          hint
          technicalMessage
        }
      }
    }
  }
`);

export function ReceivedDetailPage() {
  const { id = '' } = useParams();
  const { t } = useTranslation();
  const locale = useLocale();
  const { data, loading, error, refetch } = useQuery(RECEIVED_DETAIL, { variables: { id } });
  const [raw, setRaw] = useState<string | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
  useSubscription(INVOICE_RECEIVED, {
    onData: ({ data: event }) => {
      if (event.data?.invoiceReceived.id === id) void refetch();
    },
  });

  if (error) return <ErrorNotice title={t('errors.loadFailed')} />;
  if (loading && !data) return <Skeleton className="h-[40rem] w-full" />;
  const received = data?.receivedInvoice;
  if (!received) return null;
  const parsed = received.parsed as CanonicalInvoice | null;
  const processing = received.status === 'QUEUED' || received.status === 'PROCESSING';
  const state = processing
    ? 'pending'
    : received.status === 'VALID'
      ? 'valid'
      : received.status === 'FAILED'
        ? 'failed'
        : 'invalid';

  const loadRaw = async () => {
    if (raw !== null || !received.downloadUrl) return;
    const response = await fetch(received.downloadUrl);
    const text = await response.text();
    setRaw(received.syntax === 'PDF' ? t('received.rawPdf') : text);
  };

  return (
    <>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm text-muted">
            <Link to="/received" className="hover:text-accent">
              {t('nav.received')}
            </Link>
          </p>
          <h1 className="mt-1 text-2xl">{received.supplierName ?? received.originalFileName}</h1>
          <p className="mt-1 text-muted">
            {[
              received.invoiceNumber,
              received.detectedFormat && t(`format.${received.detectedFormat}`),
              t('received.receivedOn', { date: formatDateTime(received.receivedAt, locale) }),
            ]
              .filter(Boolean)
              .join(', ')}
          </p>
        </div>
        {received.downloadUrl && (
          <a
            href={received.downloadUrl}
            download
            className="inline-flex h-10 items-center gap-2 rounded border border-rule bg-surface px-4 text-sm font-medium hover:bg-sunken"
          >
            <Download className="h-4 w-4" aria-hidden />
            {t('received.downloadOriginal')}
          </a>
        )}
      </div>

      {received.failureReason && (
        <div className="mb-6">
          <ErrorNotice title={t('received.couldNotRead')} text={received.failureReason} />
        </div>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <Tabs.Root
          defaultValue="readable"
          onValueChange={(value) => value === 'raw' && void loadRaw()}
        >
          <Tabs.List
            aria-label={t('received.view')}
            className="mb-4 inline-flex rounded border border-rule bg-surface p-0.5 text-sm"
          >
            <Tabs.Trigger
              value="readable"
              className="rounded px-3 py-1.5 data-[state=active]:bg-sunken data-[state=active]:font-medium"
            >
              {t('received.readable')}
            </Tabs.Trigger>
            <Tabs.Trigger
              value="raw"
              className="rounded px-3 py-1.5 data-[state=active]:bg-sunken data-[state=active]:font-medium"
            >
              {t('received.raw')}
            </Tabs.Trigger>
          </Tabs.List>
          <Tabs.Content value="readable">
            {parsed ? (
              <InvoiceDocument
                invoice={parsed}
                highlight={highlight}
                seal={<ValidationSeal state={state} />}
              />
            ) : processing ? (
              <Skeleton className="h-[36rem] w-full" />
            ) : (
              <ErrorNotice title={t('received.noReadable')} />
            )}
          </Tabs.Content>
          <Tabs.Content value="raw">
            <pre className="max-h-[70vh] overflow-auto rounded-md border border-rule bg-surface p-4 text-xs leading-relaxed">
              {raw ?? t('common.loading')}
            </pre>
          </Tabs.Content>
        </Tabs.Root>

        <div className="space-y-6">
          <Panel title={t('received.bookkeeping')}>
            <dl className="space-y-2 text-sm">
              {[
                [t('received.supplier'), received.supplierName],
                [t('received.number'), received.invoiceNumber],
                [t('invoice.issueDate'), formatDate(received.issueDate, locale)],
                [t('invoice.dueDate'), formatDate(received.dueDate, locale)],
                [
                  t('invoice.grossTotal'),
                  received.totals &&
                    formatMoney(
                      received.totals.totalWithVat.amount,
                      received.totals.totalWithVat.currency,
                      locale,
                    ),
                ],
                [
                  t('received.vat'),
                  received.totals &&
                    formatMoney(
                      received.totals.vatTotal.amount,
                      received.totals.vatTotal.currency,
                      locale,
                    ),
                ],
                [
                  t('invoice.amountDue'),
                  received.totals &&
                    formatMoney(
                      received.totals.amountDue.amount,
                      received.totals.amountDue.currency,
                      locale,
                    ),
                ],
                [t('received.iban'), received.iban],
              ].map(([label, value]) => (
                <div key={String(label)} className="flex justify-between gap-4">
                  <dt className="text-muted">{label}</dt>
                  <dd className="num text-right">{value || '–'}</dd>
                </div>
              ))}
            </dl>
          </Panel>
          <Panel title={t('received.validation')}>
            {received.validation ? (
              <ValidationReportView report={received.validation} onSelectField={setHighlight} />
            ) : processing ? (
              <ProcessingBadge status={received.status} />
            ) : (
              <p className="text-sm text-muted">{t('received.noReport')}</p>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}
