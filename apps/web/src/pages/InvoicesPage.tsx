import { useQuery } from '@apollo/client';
import { FilePlus2, FileText, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { InvoiceStatusBadge } from '../components/ui/status';
import {
  Button,
  EmptyState,
  ErrorNotice,
  Input,
  LinkButton,
  PageHeader,
  Select,
  TableSkeleton,
} from '../components/ui/primitives';
import { graphql } from '../gql';
import type { InvoiceStatus } from '../gql/graphql';
import { useAuth } from '../lib/auth';
import { formatDate, formatMoney } from '../lib/format';
import { useLocale } from '../lib/i18n';

const INVOICES = graphql(`
  query Invoices($filter: InvoiceFilterInput, $first: Int, $after: String) {
    invoices(filter: $filter, first: $first, after: $after) {
      totalCount
      pageInfo {
        hasNextPage
        endCursor
      }
      edges {
        node {
          id
          number
          status
          type
          issueDate
          dueDate
          currency
          grossAmount {
            amount
            currency
          }
          customer {
            id
            name
          }
        }
      }
    }
  }
`);

const CUSTOMER_OPTIONS = graphql(`
  query CustomerOptions {
    customers(first: 100) {
      edges {
        node {
          id
          name
        }
      }
    }
  }
`);

const STATUSES: InvoiceStatus[] = ['DRAFT', 'FINALIZED', 'SENT', 'PAID', 'CANCELLED'];

function useDebounced<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export function InvoicesPage() {
  const { t } = useTranslation();
  const locale = useLocale();
  const navigate = useNavigate();
  const { canWrite } = useAuth();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') ?? '');
  const debounced = useDebounced(search);

  const status = (params.get('status') as InvoiceStatus | null) ?? null;
  const customerId = params.get('customer');
  const from = params.get('from');
  const to = params.get('to');
  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };
  useEffect(() => {
    if ((params.get('q') ?? '') !== debounced) setParam('q', debounced || null);
  }, [debounced]);

  const filter = { status, customerId, issuedFrom: from, issuedTo: to, search: debounced || null };
  const { data, loading, error, fetchMore, refetch } = useQuery(INVOICES, {
    variables: { filter, first: 25 },
    notifyOnNetworkStatusChange: true,
  });
  const customers = useQuery(CUSTOMER_OPTIONS);
  const connection = data?.invoices;
  const filtered = Boolean(status || customerId || from || to || debounced);

  return (
    <>
      <PageHeader
        title={t('invoices.title')}
        description={connection ? t('invoices.count', { count: connection.totalCount }) : undefined}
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

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_0.8fr_0.8fr]">
        <label className="relative block">
          <span className="sr-only">{t('invoices.search')}</span>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
            aria-hidden
          />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t('invoices.searchPlaceholder')}
            className="pl-9"
            type="search"
          />
        </label>
        <Select
          aria-label={t('invoices.filterStatus')}
          value={status ?? ''}
          onChange={(event) => setParam('status', event.target.value || null)}
        >
          <option value="">{t('invoices.allStatuses')}</option>
          {STATUSES.map((value) => (
            <option key={value} value={value}>
              {t(`status.invoice.${value}`)}
            </option>
          ))}
        </Select>
        <Select
          aria-label={t('invoices.filterCustomer')}
          value={customerId ?? ''}
          onChange={(event) => setParam('customer', event.target.value || null)}
        >
          <option value="">{t('invoices.allCustomers')}</option>
          {customers.data?.customers.edges.map(({ node }) => (
            <option key={node.id} value={node.id}>
              {node.name}
            </option>
          ))}
        </Select>
        <Input
          type="date"
          aria-label={t('invoices.from')}
          value={from ?? ''}
          onChange={(event) => setParam('from', event.target.value || null)}
        />
        <Input
          type="date"
          aria-label={t('invoices.to')}
          value={to ?? ''}
          onChange={(event) => setParam('to', event.target.value || null)}
        />
      </div>

      <div className="overflow-hidden rounded-md border border-rule bg-surface">
        {error ? (
          <div className="p-5">
            <ErrorNotice
              title={t('errors.loadFailed')}
              action={<Button onClick={() => void refetch()}>{t('common.retry')}</Button>}
            />
          </div>
        ) : !connection && loading ? (
          <TableSkeleton />
        ) : connection && connection.edges.length === 0 ? (
          filtered ? (
            <EmptyState
              title={t('invoices.noMatches')}
              text={t('invoices.noMatchesText')}
              action={
                <Button
                  onClick={() => {
                    setSearch('');
                    setParams({});
                  }}
                >
                  {t('invoices.clearFilters')}
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={<FileText className="h-8 w-8" aria-hidden />}
              title={t('invoices.empty')}
              text={t('invoices.emptyText')}
              action={
                canWrite && (
                  <LinkButton to="/invoices/new" variant="primary">
                    {t('invoices.new')}
                  </LinkButton>
                )
              }
            />
          )
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[44rem] text-left">
              <caption className="sr-only">{t('invoices.title')}</caption>
              <thead className="border-b border-rule bg-sunken/60 text-sm text-muted">
                <tr>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    {t('invoices.number')}
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    {t('invoices.customer')}
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    {t('invoices.date')}
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    {t('invoices.due')}
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right font-medium">
                    {t('invoices.gross')}
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    {t('invoices.status')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule">
                {connection?.edges.map(({ node }) => (
                  <tr
                    key={node.id}
                    className="cursor-pointer hover:bg-sunken/50"
                    onClick={() => navigate(`/invoices/${node.id}`)}
                  >
                    <td className="px-4 py-3">
                      <Link
                        to={`/invoices/${node.id}`}
                        className="font-medium hover:text-accent"
                        onClick={(event) => event.stopPropagation()}
                      >
                        {node.number ?? (
                          <span className="text-muted">{t('invoices.draftNumber')}</span>
                        )}
                      </Link>
                      {node.type === 'CREDIT_NOTE' && (
                        <span className="ml-2 rounded bg-sunken px-1.5 py-0.5 text-xs text-muted">
                          {t('invoices.creditNoteShort')}
                        </span>
                      )}
                    </td>
                    <td className="max-w-[16rem] truncate px-4 py-3">{node.customer.name}</td>
                    <td className="num whitespace-nowrap px-4 py-3">
                      {formatDate(node.issueDate, locale)}
                    </td>
                    <td className="num whitespace-nowrap px-4 py-3 text-muted">
                      {formatDate(node.dueDate, locale)}
                    </td>
                    <td className="num whitespace-nowrap px-4 py-3 text-right">
                      {formatMoney(node.grossAmount.amount, node.grossAmount.currency, locale)}
                    </td>
                    <td className="px-4 py-3">
                      <InvoiceStatusBadge status={node.status} />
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
            loading={loading}
            onClick={() =>
              void fetchMore({
                variables: { after: connection.pageInfo.endCursor },
                updateQuery: (previous, { fetchMoreResult }) => ({
                  invoices: {
                    ...fetchMoreResult.invoices,
                    edges: [...previous.invoices.edges, ...fetchMoreResult.invoices.edges],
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
