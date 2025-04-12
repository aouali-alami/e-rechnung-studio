import { useMutation, useQuery } from '@apollo/client';
import { zodResolver } from '@hookform/resolvers/zod';
import { customerSchema, productSchema, UNIT_CODES } from '@erechnung/shared';
import { Package, Plus, Search, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { z } from 'zod';
import { Dialog } from '../components/ui/dialog';
import {
  Button,
  Checkbox,
  EmptyState,
  ErrorNotice,
  Field,
  Input,
  PageHeader,
  Select,
  TableSkeleton,
} from '../components/ui/primitives';
import { graphql } from '../gql';
import type { CustomersListQuery, ProductsListQuery } from '../gql/graphql';
import { useAuth } from '../lib/auth';
import { decimalForInput, formatDecimal, formatMoney, parseDecimalInput } from '../lib/format';
import { useLocale } from '../lib/i18n';
import { TAX_OPTIONS } from './InvoiceEditorPage';

function useDebouncedValue(value: string) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), 300);
    return () => clearTimeout(timer);
  }, [value]);
  return debounced;
}

function SearchBox({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  return (
    <label className="relative mb-4 block max-w-md">
      <span className="sr-only">{label}</span>
      <Search
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
        aria-hidden
      />
      <Input
        type="search"
        className="pl-9"
        value={value}
        placeholder={label}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

// ------------------------------------------------------------------ customers

const CUSTOMERS = graphql(`
  query CustomersList($search: String, $after: String) {
    customers(search: $search, first: 50, after: $after) {
      totalCount
      pageInfo {
        hasNextPage
        endCursor
      }
      edges {
        node {
          id
          customerNumber
          name
          contactName
          email
          phone
          street
          addressLine2
          postCode
          city
          countryCode
          vatId
          buyerReference
          electronicAddress
          electronicAddressScheme
          publicSector
          paymentTermsDays
        }
      }
    }
  }
`);
const CREATE_CUSTOMER = graphql(`
  mutation CreateCustomer($input: CustomerInput!) {
    createCustomer(input: $input) {
      id
      name
    }
  }
`);
const UPDATE_CUSTOMER = graphql(`
  mutation UpdateCustomer($id: ID!, $input: CustomerInput!) {
    updateCustomer(id: $id, input: $input) {
      id
      name
      buyerReference
    }
  }
`);

type CustomerRow = CustomersListQuery['customers']['edges'][number]['node'];
type CustomerForm = z.input<typeof customerSchema>;

export function CustomersPage() {
  const { t } = useTranslation();
  const { canWrite } = useAuth();
  const [search, setSearch] = useState('');
  const debounced = useDebouncedValue(search);
  const { data, loading, error, refetch } = useQuery(CUSTOMERS, {
    variables: { search: debounced || null },
  });
  const [editing, setEditing] = useState<CustomerRow | 'new' | null>(null);
  const rows = data?.customers.edges.map((edge) => edge.node) ?? [];

  return (
    <>
      <PageHeader
        title={t('customers.title')}
        description={t('customers.intro')}
        actions={
          canWrite && (
            <Button
              variant="primary"
              icon={<Plus className="h-4 w-4" aria-hidden />}
              onClick={() => setEditing('new')}
            >
              {t('customers.new')}
            </Button>
          )
        }
      />
      <SearchBox value={search} onChange={setSearch} label={t('customers.search')} />
      <div className="overflow-hidden rounded-md border border-rule bg-surface">
        {error ? (
          <div className="p-5">
            <ErrorNotice title={t('errors.loadFailed')} />
          </div>
        ) : loading && !data ? (
          <TableSkeleton />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<Users className="h-8 w-8" aria-hidden />}
            title={debounced ? t('customers.noMatches') : t('customers.empty')}
            text={debounced ? undefined : t('customers.emptyText')}
            action={
              canWrite &&
              !debounced && (
                <Button variant="primary" onClick={() => setEditing('new')}>
                  {t('customers.new')}
                </Button>
              )
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-left">
              <caption className="sr-only">{t('customers.title')}</caption>
              <thead className="border-b border-rule bg-sunken/60 text-sm text-muted">
                <tr>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    {t('customers.name')}
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    {t('customers.city')}
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    {t('customers.buyerReference')}
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    {t('customers.vatId')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule">
                {rows.map((customer) => (
                  <tr key={customer.id}>
                    <td className="px-4 py-3">
                      <button
                        className="text-left font-medium hover:text-accent"
                        onClick={() => setEditing(customer)}
                      >
                        {customer.name}
                      </button>
                      {customer.publicSector && (
                        <span className="ml-2 rounded bg-accent-soft px-1.5 py-0.5 text-xs text-accent">
                          {t('customers.publicSector')}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {[customer.postCode, customer.city].filter(Boolean).join(' ') || '–'}
                    </td>
                    <td className="px-4 py-3">{customer.buyerReference ?? '–'}</td>
                    <td className="px-4 py-3">{customer.vatId ?? '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {editing && (
        <CustomerDialog
          customer={editing === 'new' ? null : editing}
          readOnly={!canWrite}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void refetch();
          }}
        />
      )}
    </>
  );
}

function CustomerDialog({
  customer,
  readOnly,
  onClose,
  onSaved,
}: {
  customer: CustomerRow | null;
  readOnly: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const [create, creating] = useMutation(CREATE_CUSTOMER);
  const [update, updating] = useMutation(UPDATE_CUSTOMER);
  const form = useForm<CustomerForm>({
    resolver: zodResolver(customerSchema),
    defaultValues: {
      customerNumber: customer?.customerNumber ?? '',
      name: customer?.name ?? '',
      contactName: customer?.contactName ?? '',
      email: customer?.email ?? '',
      phone: customer?.phone ?? '',
      street: customer?.street ?? '',
      addressLine2: customer?.addressLine2 ?? '',
      postCode: customer?.postCode ?? '',
      city: customer?.city ?? '',
      countryCode: customer?.countryCode ?? 'DE',
      vatId: customer?.vatId ?? '',
      buyerReference: customer?.buyerReference ?? '',
      electronicAddress: customer?.electronicAddress ?? '',
      electronicAddressScheme: customer?.electronicAddressScheme ?? '',
      publicSector: customer?.publicSector ?? false,
      paymentTermsDays: customer?.paymentTermsDays ?? null,
    },
  });
  const errors = form.formState.errors;
  const publicSector = form.watch('publicSector');
  const field = (
    name: keyof CustomerForm,
    label: string,
    options: { required?: boolean; hint?: string; className?: string; type?: string } = {},
  ) => (
    <Field
      label={label}
      required={options.required}
      hint={options.hint}
      error={errors[name]?.message}
      className={options.className}
    >
      {(props) => (
        <Input
          type={options.type ?? 'text'}
          disabled={readOnly}
          {...props}
          {...form.register(name)}
        />
      )}
    </Field>
  );

  const submit = form.handleSubmit(async (values) => {
    const input = customerSchema.parse(values);
    if (customer) await update({ variables: { id: customer.id, input } });
    else await create({ variables: { input } });
    toast.success(t('customers.saved'));
    onSaved();
  });

  return (
    <Dialog
      open
      wide
      onOpenChange={(open) => !open && onClose()}
      title={customer ? customer.name : t('customers.new')}
      footer={
        !readOnly && (
          <>
            <Button onClick={onClose}>{t('common.cancel')}</Button>
            <Button
              variant="primary"
              loading={creating.loading || updating.loading}
              onClick={() => void submit()}
            >
              {t('common.save')}
            </Button>
          </>
        )
      }
    >
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
        {field('name', t('customers.name'), { required: true, className: 'sm:col-span-2' })}
        {field('street', t('settings.street'))}
        {field('addressLine2', t('settings.addressLine2'))}
        {field('postCode', t('settings.postCode'))}
        {field('city', t('settings.city'))}
        {field('countryCode', t('settings.country'))}
        {field('vatId', t('customers.vatId'), { hint: t('customers.vatIdHint') })}
        <div className="sm:col-span-2">
          <Checkbox
            label={t('customers.publicSectorLabel')}
            disabled={readOnly}
            {...form.register('publicSector')}
          />
        </div>
        {field(
          'buyerReference',
          publicSector ? t('customers.leitwegId') : t('customers.buyerReference'),
          {
            hint: publicSector ? t('customers.leitwegHint') : t('customers.buyerReferenceHint'),
            className: 'sm:col-span-2',
          },
        )}
        {field('contactName', t('customers.contactName'))}
        {field('email', t('customers.email'), { type: 'email', hint: t('customers.emailHint') })}
        {field('phone', t('customers.phone'))}
        {field('customerNumber', t('customers.number'))}
        <Field label={t('customers.paymentTerms')} hint={t('customers.paymentTermsHint')}>
          {(props) => (
            <Input
              type="number"
              min={0}
              disabled={readOnly}
              {...props}
              {...form.register('paymentTermsDays', {
                setValueAs: (value) => (value === '' || value === null ? null : Number(value)),
              })}
            />
          )}
        </Field>
      </form>
    </Dialog>
  );
}

// ------------------------------------------------------------------ products

const PRODUCTS = graphql(`
  query ProductsList($search: String) {
    products(search: $search, first: 100) {
      totalCount
      edges {
        node {
          id
          sku
          name
          description
          unitCode
          unitPrice
          vatCategory
          vatRate
        }
      }
    }
  }
`);
const CREATE_PRODUCT = graphql(`
  mutation CreateProduct($input: ProductInput!) {
    createProduct(input: $input) {
      id
    }
  }
`);
const UPDATE_PRODUCT = graphql(`
  mutation UpdateProduct($id: ID!, $input: ProductInput!) {
    updateProduct(id: $id, input: $input) {
      id
    }
  }
`);

type ProductRow = ProductsListQuery['products']['edges'][number]['node'];

export function ProductsPage() {
  const { t } = useTranslation();
  const locale = useLocale();
  const { canWrite } = useAuth();
  const [search, setSearch] = useState('');
  const debounced = useDebouncedValue(search);
  const { data, loading, error, refetch } = useQuery(PRODUCTS, {
    variables: { search: debounced || null },
  });
  const [editing, setEditing] = useState<ProductRow | 'new' | null>(null);
  const rows = data?.products.edges.map((edge) => edge.node) ?? [];

  return (
    <>
      <PageHeader
        title={t('products.title')}
        description={t('products.intro')}
        actions={
          canWrite && (
            <Button
              variant="primary"
              icon={<Plus className="h-4 w-4" aria-hidden />}
              onClick={() => setEditing('new')}
            >
              {t('products.new')}
            </Button>
          )
        }
      />
      <SearchBox value={search} onChange={setSearch} label={t('products.search')} />
      <div className="overflow-hidden rounded-md border border-rule bg-surface">
        {error ? (
          <div className="p-5">
            <ErrorNotice title={t('errors.loadFailed')} />
          </div>
        ) : loading && !data ? (
          <TableSkeleton />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<Package className="h-8 w-8" aria-hidden />}
            title={debounced ? t('products.noMatches') : t('products.empty')}
            text={debounced ? undefined : t('products.emptyText')}
            action={
              canWrite &&
              !debounced && (
                <Button variant="primary" onClick={() => setEditing('new')}>
                  {t('products.new')}
                </Button>
              )
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-left">
              <caption className="sr-only">{t('products.title')}</caption>
              <thead className="border-b border-rule bg-sunken/60 text-sm text-muted">
                <tr>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    {t('products.name')}
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    {t('products.sku')}
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    {t('products.unit')}
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right font-medium">
                    {t('products.price')}
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    {t('products.tax')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule">
                {rows.map((product) => (
                  <tr key={product.id}>
                    <td className="px-4 py-3">
                      <button
                        className="text-left font-medium hover:text-accent"
                        onClick={() => setEditing(product)}
                      >
                        {product.name}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-muted">{product.sku ?? '–'}</td>
                    <td className="px-4 py-3">
                      {t(`units.${product.unitCode}`, { defaultValue: product.unitCode })}
                    </td>
                    <td className="num px-4 py-3 text-right">
                      {formatDecimal(product.unitPrice, locale, 2)} €
                    </td>
                    <td className="px-4 py-3 text-sm">
                      {t(
                        `vatCategory.option.${product.vatCategory === 'S' ? `S${Number(product.vatRate)}` : product.vatCategory}`,
                        {
                          defaultValue: `${product.vatCategory} ${product.vatRate} %`,
                        },
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {editing && (
        <ProductDialog
          product={editing === 'new' ? null : editing}
          readOnly={!canWrite}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void refetch();
          }}
        />
      )}
      <p className="sr-only">{formatMoney(0, 'EUR', locale)}</p>
    </>
  );
}

function ProductDialog({
  product,
  readOnly,
  onClose,
  onSaved,
}: {
  product: ProductRow | null;
  readOnly: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const [create, creating] = useMutation(CREATE_PRODUCT);
  const [update, updating] = useMutation(UPDATE_PRODUCT);
  const [priceError, setPriceError] = useState<string | null>(null);
  const form = useForm<{
    name: string;
    sku: string;
    description: string;
    unitCode: string;
    unitPrice: string;
    tax: string;
  }>({
    defaultValues: {
      name: product?.name ?? '',
      sku: product?.sku ?? '',
      description: product?.description ?? '',
      unitCode: product?.unitCode ?? 'C62',
      unitPrice: decimalForInput(product?.unitPrice, locale),
      tax: product
        ? product.vatCategory === 'S'
          ? `S${Number(product.vatRate)}`
          : product.vatCategory
        : 'S19',
    },
  });
  const submit = form.handleSubmit(async (values) => {
    const price = parseDecimalInput(values.unitPrice, locale);
    if (price === null) {
      setPriceError(t('validation.number'));
      return;
    }
    const option = TAX_OPTIONS.find((entry) => entry.key === values.tax) ?? TAX_OPTIONS[0];
    const input = productSchema.parse({
      name: values.name,
      sku: values.sku,
      description: values.description,
      unitCode: values.unitCode,
      unitPrice: price,
      vatCategory: option.category,
      vatRate: option.rate,
    });
    if (product) await update({ variables: { id: product.id, input } });
    else await create({ variables: { input } });
    toast.success(t('products.saved'));
    onSaved();
  });
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={product ? product.name : t('products.new')}
      footer={
        !readOnly && (
          <>
            <Button onClick={onClose}>{t('common.cancel')}</Button>
            <Button
              variant="primary"
              loading={creating.loading || updating.loading}
              onClick={() => void submit()}
            >
              {t('common.save')}
            </Button>
          </>
        )
      }
    >
      <form onSubmit={submit} className="grid gap-4" noValidate>
        <Field
          label={t('products.name')}
          required
          error={form.formState.errors.name && t('validation.required')}
        >
          {(props) => (
            <Input disabled={readOnly} {...props} {...form.register('name', { required: true })} />
          )}
        </Field>
        <Field label={t('products.description')}>
          {(props) => <Input disabled={readOnly} {...props} {...form.register('description')} />}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('products.sku')}>
            {(props) => <Input disabled={readOnly} {...props} {...form.register('sku')} />}
          </Field>
          <Field label={t('products.unit')}>
            {(props) => (
              <Select disabled={readOnly} {...props} {...form.register('unitCode')}>
                {UNIT_CODES.map((code) => (
                  <option key={code} value={code}>
                    {t(`units.${code}`)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={t('products.netPrice')} required error={priceError ?? undefined}>
            {(props) => (
              <Input
                inputMode="decimal"
                className="num text-right"
                disabled={readOnly}
                {...props}
                {...form.register('unitPrice')}
              />
            )}
          </Field>
          <Field label={t('products.tax')}>
            {(props) => (
              <Select disabled={readOnly} {...props} {...form.register('tax')}>
                {TAX_OPTIONS.map((option) => (
                  <option key={option.key} value={option.key}>
                    {t(`vatCategory.option.${option.key}`)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
      </form>
    </Dialog>
  );
}
