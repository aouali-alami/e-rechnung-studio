import { useMutation, useQuery } from '@apollo/client';
import clsx from 'clsx';
import { Archive, Download, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import {
  Button,
  EmptyState,
  ErrorNotice,
  PageHeader,
  Panel,
  Skeleton,
  TableSkeleton,
} from '../components/ui/primitives';
import { graphql } from '../gql';
import { useAuth } from '../lib/auth';
import { formatDateTime } from '../lib/format';
import { useLocale } from '../lib/i18n';
import { apiFetch, problemOf } from '../lib/session';

const YEARS = graphql(`
  query ArchiveYears {
    archiveYears {
      year
      documents
      issued
      received
    }
  }
`);
const ENTRIES = graphql(`
  query ArchiveEntries($year: Int!, $skip: Int!) {
    archiveEntries(year: $year, first: 50, skip: $skip) {
      total
      nodes {
        id
        seq
        kind
        fileName
        invoiceNumber
        mimeType
        size
        sha256
        prevHash
        chainHash
        createdAt
      }
    }
  }
`);
const VERIFY = graphql(`
  mutation VerifyArchive($checkContent: Boolean!) {
    verifyArchive(checkContent: $checkContent) {
      valid
      entries
      lastHash
      brokenAt {
        seq
        entryId
        reason
      }
    }
  }
`);

const sizeOf = (bytes: number) => (bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`);

export function ArchivePage() {
  const { t } = useTranslation();
  const locale = useLocale();
  const { canWrite } = useAuth();
  const years = useQuery(YEARS);
  const [year, setYear] = useState<number | null>(null);
  const [skip, setSkip] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [verify, verification] = useMutation(VERIFY);
  useEffect(() => {
    if (year === null && years.data?.archiveYears[0]) setYear(years.data.archiveYears[0].year);
  }, [year, years.data]);
  const entries = useQuery(ENTRIES, { variables: { year: year ?? 0, skip }, skip: year === null });
  const result = verification.data?.verifyArchive;

  const exportYear = async () => {
    if (year === null) return;
    setExporting(true);
    const response = await apiFetch(`/v1/archive/export?year=${year}`);
    setExporting(false);
    if (!response.ok) {
      toast.error((await problemOf(response)).message);
      return;
    }
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = url;
    link.download = `archiv-${year}.zip`;
    link.click();
    URL.revokeObjectURL(url);
  };

  if (years.error) return <ErrorNotice title={t('errors.loadFailed')} />;

  return (
    <>
      <PageHeader title={t('archive.title')} description={t('archive.intro')} />

      <Panel className="mb-6" title={t('archive.integrity')}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-prose text-sm text-muted">{t('archive.integrityText')}</div>
          <div className="flex flex-wrap gap-2">
            <Button
              loading={verification.loading}
              onClick={() => void verify({ variables: { checkContent: false } })}
            >
              {t('archive.verify')}
            </Button>
            <Button
              loading={verification.loading}
              onClick={() => void verify({ variables: { checkContent: true } })}
            >
              {t('archive.verifyContent')}
            </Button>
          </div>
        </div>
        {result && (
          <div
            role="status"
            className={clsx(
              'mt-4 flex items-start gap-3 rounded-md border px-4 py-3',
              result.valid ? 'border-valid/40 bg-valid/5' : 'border-invalid/40 bg-invalid/5',
            )}
          >
            {result.valid ? (
              <ShieldCheck className="h-6 w-6 shrink-0 text-valid" aria-hidden />
            ) : (
              <ShieldAlert className="h-6 w-6 shrink-0 text-invalid" aria-hidden />
            )}
            <div className="text-sm">
              <p className="font-semibold">
                {result.valid
                  ? t('archive.chainValid', { count: result.entries })
                  : t('archive.chainBroken')}
              </p>
              {result.brokenAt ? (
                <p className="mt-1">
                  {t('archive.brokenAt', {
                    seq: result.brokenAt.seq,
                    reason: t(`archive.reason.${result.brokenAt.reason}`, {
                      defaultValue: result.brokenAt.reason,
                    }),
                  })}
                </p>
              ) : (
                <p className="mt-1 break-all text-muted">
                  {t('archive.lastHash', { hash: result.lastHash })}
                </p>
              )}
            </div>
          </div>
        )}
      </Panel>

      {years.loading && !years.data ? (
        <Skeleton className="h-64 w-full" />
      ) : years.data?.archiveYears.length === 0 ? (
        <Panel>
          <EmptyState
            icon={<Archive className="h-8 w-8" aria-hidden />}
            title={t('archive.empty')}
            text={t('archive.emptyText')}
          />
        </Panel>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label={t('archive.years')}
              className="inline-flex flex-wrap gap-1 rounded border border-rule bg-surface p-0.5 text-sm"
            >
              {years.data?.archiveYears.map((entry) => (
                <button
                  key={entry.year}
                  role="tab"
                  aria-selected={entry.year === year}
                  onClick={() => {
                    setYear(entry.year);
                    setSkip(0);
                  }}
                  className={clsx(
                    'rounded px-3 py-1.5',
                    entry.year === year ? 'bg-sunken font-medium' : 'text-muted hover:text-ink',
                  )}
                >
                  {entry.year} <span className="text-muted">({entry.documents})</span>
                </button>
              ))}
            </div>
            {canWrite && year !== null && (
              <Button
                icon={<Download className="h-4 w-4" aria-hidden />}
                loading={exporting}
                onClick={() => void exportYear()}
              >
                {t('archive.export', { year })}
              </Button>
            )}
          </div>
          <div className="overflow-hidden rounded-md border border-rule bg-surface">
            {entries.loading && !entries.data ? (
              <TableSkeleton />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[48rem] text-left text-sm">
                  <caption className="sr-only">{t('archive.entries', { year })}</caption>
                  <thead className="border-b border-rule bg-sunken/60 text-muted">
                    <tr>
                      <th scope="col" className="px-4 py-2.5 font-medium">
                        {t('archive.seq')}
                      </th>
                      <th scope="col" className="px-4 py-2.5 font-medium">
                        {t('archive.file')}
                      </th>
                      <th scope="col" className="px-4 py-2.5 font-medium">
                        {t('archive.kind')}
                      </th>
                      <th scope="col" className="px-4 py-2.5 font-medium">
                        {t('archive.archivedAt')}
                      </th>
                      <th scope="col" className="px-4 py-2.5 font-medium">
                        SHA-256
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rule">
                    {entries.data?.archiveEntries.nodes.map((entry) => (
                      <tr key={entry.id}>
                        <td className="num px-4 py-2.5">{entry.seq}</td>
                        <td className="px-4 py-2.5">
                          <span className="block max-w-[18rem] truncate">{entry.fileName}</span>
                          <span className="text-xs text-muted">{sizeOf(entry.size)}</span>
                        </td>
                        <td className="px-4 py-2.5">{t(`archive.kinds.${entry.kind}`)}</td>
                        <td className="num whitespace-nowrap px-4 py-2.5">
                          {formatDateTime(entry.createdAt, locale)}
                        </td>
                        <td className="px-4 py-2.5">
                          <span className="text-xs text-muted" title={entry.sha256}>
                            {entry.sha256.slice(0, 20)}…
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          {entries.data && entries.data.archiveEntries.total > 50 && (
            <div className="mt-4 flex items-center justify-center gap-3 text-sm">
              <Button
                size="sm"
                disabled={skip === 0}
                onClick={() => setSkip(Math.max(0, skip - 50))}
              >
                {t('common.previous')}
              </Button>
              <span className="text-muted">
                {t('common.range', {
                  from: skip + 1,
                  to: Math.min(skip + 50, entries.data.archiveEntries.total),
                  total: entries.data.archiveEntries.total,
                })}
              </span>
              <Button
                size="sm"
                disabled={skip + 50 >= entries.data.archiveEntries.total}
                onClick={() => setSkip(skip + 50)}
              >
                {t('common.next')}
              </Button>
            </div>
          )}
        </>
      )}
    </>
  );
}
