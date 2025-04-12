import { useQuery } from '@apollo/client';
import * as Popover from '@radix-ui/react-popover';
import clsx from 'clsx';
import { Check, ChevronsUpDown } from 'lucide-react';
import { type KeyboardEvent, useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { graphql } from '../../gql';

const CUSTOMER_SEARCH = graphql(`
  query CustomerSearch($search: String) {
    customers(search: $search, first: 20) {
      edges {
        node {
          id
          name
          city
          buyerReference
          publicSector
          paymentTermsDays
          vatId
          countryCode
        }
      }
    }
  }
`);

export interface CustomerOption {
  id: string;
  name: string;
  city?: string | null;
  buyerReference?: string | null;
  publicSector?: boolean;
  paymentTermsDays?: number | null;
  vatId?: string | null;
  countryCode?: string;
}

/** Accessible combobox to choose the invoice recipient. */
export function CustomerPicker({
  value,
  onChange,
  invalid,
  id,
}: {
  value: CustomerOption | null;
  onChange: (customer: CustomerOption) => void;
  invalid?: boolean;
  id?: string;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [active, setActive] = useState(0);
  const listId = useId();
  const { data, loading } = useQuery(CUSTOMER_SEARCH, {
    variables: { search: search || null },
    skip: !open,
  });
  const options = data?.customers.edges.map((edge) => edge.node) ?? [];
  useEffect(() => setActive(0), [search]);

  const choose = (customer: CustomerOption) => {
    onChange(customer);
    setOpen(false);
    setSearch('');
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((index) => Math.min(index + 1, options.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter' && options[active]) {
      event.preventDefault();
      choose(options[active]);
    }
  };

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        id={id}
        aria-invalid={invalid}
        className={clsx(
          'flex h-10 w-full items-center justify-between gap-2 rounded border bg-surface px-3 text-left',
          invalid ? 'border-invalid' : 'border-rule',
        )}
      >
        <span className={clsx('truncate', !value && 'text-muted')}>
          {value ? value.name : t('editor.chooseCustomer')}
        </span>
        <ChevronsUpDown className="h-4 w-4 shrink-0 text-muted" aria-hidden />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={4}
          className="z-50 w-[var(--radix-popover-trigger-width)] min-w-[18rem] rounded-md border border-rule bg-surface p-1 shadow-lg"
        >
          <input
            autoFocus
            role="combobox"
            aria-expanded
            aria-controls={listId}
            aria-activedescendant={options[active] ? `${listId}-${options[active].id}` : undefined}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={onKeyDown}
            placeholder={t('editor.searchCustomer')}
            className="mb-1 h-9 w-full rounded border border-rule bg-paper px-2.5 text-base"
          />
          <ul id={listId} role="listbox" className="max-h-64 overflow-y-auto">
            {loading && options.length === 0 && (
              <li className="px-2.5 py-2 text-sm text-muted">{t('common.loading')}</li>
            )}
            {!loading && options.length === 0 && (
              <li className="px-2.5 py-2 text-sm text-muted">{t('editor.noCustomer')}</li>
            )}
            {options.map((customer, index) => (
              <li
                key={customer.id}
                id={`${listId}-${customer.id}`}
                role="option"
                aria-selected={value?.id === customer.id}
                onMouseEnter={() => setActive(index)}
                onClick={() => choose(customer)}
                className={clsx(
                  'flex cursor-pointer items-center gap-2 rounded px-2.5 py-2',
                  index === active && 'bg-sunken',
                )}
              >
                <Check
                  className={clsx(
                    'h-4 w-4 shrink-0',
                    value?.id === customer.id ? 'text-accent' : 'invisible',
                  )}
                  aria-hidden
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{customer.name}</span>
                  <span className="block truncate text-xs text-muted">
                    {[
                      customer.city,
                      customer.buyerReference &&
                        `${t('editor.leitwegShort')} ${customer.buyerReference}`,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

const PRODUCT_SEARCH = graphql(`
  query ProductSearch($search: String) {
    products(search: $search, first: 8) {
      edges {
        node {
          id
          name
          description
          unitCode
          unitPrice
          vatCategory
          vatRate
          sku
        }
      }
    }
  }
`);

export interface ProductOption {
  id: string;
  name: string;
  description?: string | null;
  unitCode: string;
  unitPrice: string;
  vatCategory: string;
  vatRate: string;
}

/** Suggestions under the line description; choosing one fills the line. */
export function ProductSuggestions({
  query,
  onChoose,
  visible,
}: {
  query: string;
  onChoose: (product: ProductOption) => void;
  visible: boolean;
}) {
  const { t } = useTranslation();
  const { data } = useQuery(PRODUCT_SEARCH, {
    variables: { search: query },
    skip: !visible || query.trim().length < 2,
  });
  const products = data?.products.edges.map((edge) => edge.node) ?? [];
  if (!visible || products.length === 0) return null;
  return (
    <ul
      role="listbox"
      aria-label={t('editor.productSuggestions')}
      className="absolute left-0 right-0 top-full z-20 mt-1 rounded-md border border-rule bg-surface p-1 shadow-lg"
    >
      {products.map((product) => (
        <li key={product.id} role="option" aria-selected={false}>
          <button
            type="button"
            onMouseDown={(event) => {
              event.preventDefault();
              onChoose(product);
            }}
            className="flex w-full items-center justify-between gap-3 rounded px-2.5 py-1.5 text-left hover:bg-sunken"
          >
            <span className="truncate">{product.name}</span>
            <span className="num shrink-0 text-sm text-muted">{product.sku}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
