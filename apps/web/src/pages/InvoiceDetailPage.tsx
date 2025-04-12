import { useMutation, useQuery, useSubscription } from '@apollo/client';
import type { Invoice as CanonicalInvoice } from '@erechnung/einvoice';
import * as Tabs from '@radix-ui/react-tabs';
import clsx from 'clsx';
import { Download, FileMinus, Pencil, RefreshCw, Send, Wallet } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { InvoiceDocument } from '../components/invoice/InvoiceDocument';
import { ValidationReportView } from '../components/invoice/ValidationReportView';
import { type SealState, ValidationSeal } from '../components/invoice/ValidationSeal';
import { ConfirmDialog, Dialog } from '../components/ui/dialog';
import { Button, ErrorNotice, LinkButton, Panel, Skeleton } from '../components/ui/primitives';
import { InvoiceStatusBadge, ProcessingBadge } from '../components/ui/status';
import { graphql } from '../gql';
import type { InvoiceDetailQuery } from '../gql/graphql';
import { useAuth } from '../lib/auth';
import { formatDateTime, formatMoney } from '../lib/format';
import { useLocale } from '../lib/i18n';

const DETAIL = graphql(`
  query InvoiceDetail($id: ID!) {
    invoice(id: $id) {
      id
      number
      status
      type
      issueDate
      dueDate
      currency
      createdAt
      finalizedAt
      sentAt
      paidAt
      cancelledAt
      grossAmount {
        amount
        currency
      }
      amountDue {
        amount
        currency
      }
      customer {
        id
        name
      }
      canonical
      originalInvoice {
        id
        number
      }
      correctedBy {
        id
        number
        status
      }
      documents {
        id
        format
        status
        sha256
        fileName
        size
        failureReason
        downloadUrl
        updatedAt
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
      auditTrail(last: 20) {
        id
        action
        actorLabel
        actorType
        createdAt
      }
    }
  }
`);

const DOCUMENT_PROCESSED = graphql(`
  subscription DocumentProcessed($invoiceId: ID!) {
    documentProcessed(invoiceId: $invoiceId) {
      id
      format
      status
      failureReason
    }
  }
`);

const MARK_SENT = graphql(`
  mutation MarkSent($id: ID!) {
    markInvoiceSent(id: $id) {
      __typename
      ... on Invoice {
        id
        status
        sentAt
      }
      ... on InvoiceNotEditable {
        message
      }
    }
  }
`);
const MARK_PAID = graphql(`
  mutation MarkPaid($id: ID!) {
    markInvoicePaid(id: $id) {
      __typename
      ... on Invoice {
        id
        status
        paidAt
      }
      ... on InvoiceNotEditable {
        message
      }
    }
  }
`);
const CREDIT = graphql(`
  mutation CreateCredit($id: ID!) {
    createCreditNote(invoiceId: $id) {
      __typename
      ... on Invoice {
        id
      }
      ... on InvoiceNotEditable {
        message
      }
    }
  }
`);
const REGENERATE = graphql(`
  mutation Regenerate($id: ID!) {
    regenerateDocuments(id: $id) {
      __typename
      ... on Invoice {
        id
      }
      ... on InvoiceNotEditable {
        message
      }
    }
  }
`);

type Doc = InvoiceDetailQuery['invoice']['documents'][number];

function sealOf(status: string, documents: Doc[]): { state: SealState; detail?: string } {
  if (status === 'DRAFT') return { state: 'draft' };
  const xml = documents.filter((document) => document.format !== 'PDF');
  if (
    xml.length === 0 ||
    xml.some((document) => document.status === 'QUEUED' || document.status === 'PROCESSING')
  )
    return { state: 'pending' };
  if (xml.some((document) => document.status === 'FAILED')) return { state: 'failed' };
  if (xml.some((document) => document.status === 'INVALID')) return { state: 'invalid' };
  return { state: 'valid' };
}

export function InvoiceDetailPage() {
  const { id = '' } = useParams();
  const { t } = useTranslation();
  const locale = useLocale();
  const navigate = useNavigate();
  const { canWrite } = useAuth();
  const { data, loading, error, refetch } = useQuery(DETAIL, { variables: { id } });
  const [highlight, setHighlight] = useState<string | null>(null);
  const [confirmCredit, setConfirmCredit] = useState(false);
  const [report, setReport] = useState<Doc | null>(null);
  const [markSent, sending] = useMutation(MARK_SENT);
  const [markPaid, paying] = useMutation(MARK_PAID);
  const [credit, crediting] = useMutation(CREDIT);
  const [regenerate, regenerating] = useMutation(REGENERATE);

  const invoice = data?.invoice;
  // Live status while documents are generated and validated.
  useSubscription(DOCUMENT_PROCESSED, {
    variables: { invoiceId: id },
    skip: !invoice || invoice.status === 'DRAFT',
    onData: ({ data: event }) => {
      const document = event.data?.documentProcessed;
      if (document && ['VALID', 'INVALID', 'FAILED'].includes(document.status)) void refetch();
    },
  });

  if (error) return <ErrorNotice title={t('errors.loadFailed')} text={error.message} />;
  if (loading && !invoice) return <Skeleton className="h-[40rem] w-full" />;
  if (!invoice) return null;

  const canonical = invoice.canonical as CanonicalInvoice | null;
  const seal = sealOf(invoice.status, invoice.documents);
  const isCredit = invoice.type === 'CREDIT_NOTE';
  type Outcome = { __typename: string; message?: string } | null | undefined;
  const run = async (action: () => Promise<Outcome>, success: string) => {
    const value = await action();
    if (value?.__typename === 'Invoice') toast.success(success);
    else if (value?.message) toast.error(value.message);
  };

  const timeline = [
    { key: 'created', at: invoice.createdAt },
    { key: 'finalized', at: invoice.finalizedAt },
    { key: 'sent', at: invoice.sentAt },
    { key: 'paid', at: invoice.paidAt },
    { key: 'cancelled', at: invoice.cancelledAt },
  ].filter((step) => step.at || ['created', 'finalized', 'sent', 'paid'].includes(step.key));

  return (
    <>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm text-muted">
            <Link to="/invoices" className="hover:text-accent">
              {t('nav.invoices')}
            </Link>
          </p>
          <h1 className="mt-1 flex flex-wrap items-center gap-3 text-2xl">
            {isCredit ? t('invoice.creditNote') : t('invoice.invoice')}{' '}
            {invoice.number ?? t('invoices.draftNumber')}
            <InvoiceStatusBadge status={invoice.status} />
          </h1>
          <p className="mt-1 text-muted">
            {invoice.customer.name},{' '}
            {formatMoney(invoice.grossAmount.amount, invoice.currency, locale)}
          </p>
        </div>
        {canWrite && (
          <div className="flex flex-wrap gap-2">
            {invoice.status === 'DRAFT' && (
              <LinkButton
                to={`/invoices/${invoice.id}/edit`}
                variant="primary"
                icon={<Pencil className="h-4 w-4" aria-hidden />}
              >
                {t('detail.edit')}
              </LinkButton>
            )}
            {invoice.status === 'FINALIZED' && (
              <Button
                icon={<Send className="h-4 w-4" aria-hidden />}
                loading={sending.loading}
                onClick={() =>
                  void run(
                    async () => (await markSent({ variables: { id } })).data?.markInvoiceSent,
                    t('detail.markedSent'),
                  )
                }
              >
                {t('detail.markSent')}
              </Button>
            )}
            {(invoice.status === 'FINALIZED' || invoice.status === 'SENT') && (
              <Button
                icon={<Wallet className="h-4 w-4" aria-hidden />}
                loading={paying.loading}
                onClick={() =>
                  void run(
                    async () => (await markPaid({ variables: { id } })).data?.markInvoicePaid,
                    t('detail.markedPaid'),
                  )
                }
              >
                {t('detail.markPaid')}
              </Button>
            )}
            {!isCredit && ['FINALIZED', 'SENT', 'PAID'].includes(invoice.status) && (
              <Button
                icon={<FileMinus className="h-4 w-4" aria-hidden />}
                onClick={() => setConfirmCredit(true)}
              >
                {t('detail.createCreditNote')}
              </Button>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div>
          {canonical ? (
            <InvoiceDocument
              invoice={canonical}
              highlight={highlight}
              seal={<ValidationSeal state={seal.state} />}
            />
          ) : (
            <ErrorNotice title={t('detail.noPreview')} text={t('detail.noPreviewText')} />
          )}
        </div>

        <div className="space-y-6">
          {invoice.status !== 'DRAFT' && (
            <Panel
              title={t('detail.documents')}
              actions={
                canWrite &&
                invoice.documents.some((document) =>
                  ['FAILED', 'INVALID'].includes(document.status),
                ) && (
                  <Button
                    size="sm"
                    loading={regenerating.loading}
                    icon={<RefreshCw className="h-4 w-4" aria-hidden />}
                    onClick={() =>
                      void run(
                        async () =>
                          (await regenerate({ variables: { id } })).data?.regenerateDocuments,
                        t('detail.regenerating'),
                      )
                    }
                  >
                    {t('detail.regenerate')}
                  </Button>
                )
              }
            >
              <ul className="divide-y divide-rule">
                {invoice.documents.map((document) => (
                  <li key={document.id} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium">{t(`format.${document.format}`)}</p>
                        <ProcessingBadge status={document.status} />
                      </div>
                      {document.downloadUrl ? (
                        <a
                          href={document.downloadUrl}
                          className="inline-flex h-8 items-center gap-1.5 rounded border border-rule px-3 text-sm hover:bg-sunken"
                          download
                        >
                          <Download className="h-4 w-4" aria-hidden />
                          {t('detail.download')}
                        </a>
                      ) : null}
                    </div>
                    {document.failureReason && (
                      <p className="mt-1 text-sm text-invalid">{document.failureReason}</p>
                    )}
                    {document.validation && (
                      <button
                        className="mt-1 text-sm text-accent hover:underline"
                        onClick={() => setReport(document)}
                      >
                        {t('detail.showReport')}
                      </button>
                    )}
                    {document.sha256 && (
                      <p className="mt-1 truncate text-xs text-muted" title={document.sha256}>
                        SHA-256 {document.sha256.slice(0, 16)}…
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          <Panel title={t('detail.timeline')}>
            <ol className="space-y-3">
              {timeline.map((step) => (
                <li key={step.key} className="flex gap-3">
                  <span
                    aria-hidden
                    className={clsx(
                      'mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full',
                      step.at
                        ? step.key === 'cancelled'
                          ? 'bg-invalid'
                          : 'bg-accent'
                        : 'border border-rule bg-surface',
                    )}
                  />
                  <div className="text-sm">
                    <p className={step.at ? 'font-medium' : 'text-muted'}>
                      {t(`detail.step.${step.key}`)}
                    </p>
                    {step.at && <p className="text-muted">{formatDateTime(step.at, locale)}</p>}
                  </div>
                </li>
              ))}
            </ol>
            {invoice.originalInvoice && (
              <p className="mt-4 text-sm">
                {t('detail.correctsInvoice')}{' '}
                <Link
                  className="font-medium text-accent hover:underline"
                  to={`/invoices/${invoice.originalInvoice.id}`}
                >
                  {invoice.originalInvoice.number}
                </Link>
              </p>
            )}
            {invoice.correctedBy.length > 0 && (
              <div className="mt-4 text-sm">
                <p>{t('detail.correctedBy')}</p>
                <ul className="mt-1">
                  {invoice.correctedBy.map((note) => (
                    <li key={note.id}>
                      <Link
                        className="font-medium text-accent hover:underline"
                        to={`/invoices/${note.id}`}
                      >
                        {note.number ?? t('invoices.draftNumber')}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Panel>

          <Panel title={t('detail.auditTrail')}>
            <Tabs.Root defaultValue="events">
              <Tabs.List className="sr-only">
                <Tabs.Trigger value="events">{t('detail.auditTrail')}</Tabs.Trigger>
              </Tabs.List>
              <Tabs.Content value="events">
                <ul className="space-y-2 text-sm">
                  {invoice.auditTrail.map((event) => (
                    <li key={event.id} className="flex justify-between gap-3">
                      <span>
                        {t(`audit.${event.action}`, { defaultValue: event.action })}
                        <span className="block text-xs text-muted">{event.actorLabel}</span>
                      </span>
                      <span className="shrink-0 text-xs text-muted">
                        {formatDateTime(event.createdAt, locale)}
                      </span>
                    </li>
                  ))}
                </ul>
              </Tabs.Content>
            </Tabs.Root>
          </Panel>
        </div>
      </div>

      <ConfirmDialog
        open={confirmCredit}
        onOpenChange={setConfirmCredit}
        title={t('detail.creditTitle')}
        text={t('detail.creditText')}
        confirmLabel={t('detail.createCreditNote')}
        loading={crediting.loading}
        onConfirm={async () => {
          const result = (await credit({ variables: { id } })).data?.createCreditNote;
          setConfirmCredit(false);
          if (result?.__typename === 'Invoice') navigate(`/invoices/${result.id}/edit`);
          else if (result && 'message' in result) toast.error(result.message);
        }}
      />

      <Dialog
        open={Boolean(report)}
        onOpenChange={(open) => !open && setReport(null)}
        title={report ? t('detail.reportTitle', { format: t(`format.${report.format}`) }) : ''}
        wide
      >
        {report?.validation && (
          <ValidationReportView
            report={report.validation}
            onSelectField={(field) => {
              setHighlight(field);
              setReport(null);
            }}
          />
        )}
      </Dialog>
    </>
  );
}
