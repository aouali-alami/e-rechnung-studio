import { useMutation, useQuery } from '@apollo/client';
import { calculateTotals, type InvoiceDraft, type VatCategoryCode } from '@erechnung/einvoice';
import { UNIT_CODES } from '@erechnung/shared';
import clsx from 'clsx';
import { ArrowDown, ArrowUp, CircleAlert, CircleCheck, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFieldArray, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  CustomerPicker,
  type CustomerOption,
  ProductSuggestions,
} from '../components/invoice/pickers';
import { ConfirmDialog } from '../components/ui/dialog';
import {
  Button,
  ErrorNotice,
  Field,
  Input,
  Kbd,
  PageHeader,
  Panel,
  Select,
  Skeleton,
  Textarea,
} from '../components/ui/primitives';
import { graphql } from '../gql';
import type { InvoiceInput } from '../gql/graphql';
import { useAuth } from '../lib/auth';
import {
  addDaysIso,
  decimalForInput,
  formatDecimal,
  formatMoney,
  parseDecimalInput,
  todayIso,
} from '../lib/format';
import { useLocale } from '../lib/i18n';

const DRAFT = graphql(`
  query InvoiceDraft($id: ID!) {
    invoice(id: $id) {
      id
      status
      number
      type
      issueDate
      dueDate
      deliveryDate
      servicePeriodStart
      servicePeriodEnd
      currency
      buyerReference
      purchaseOrderReference
      note
      paymentTerms
      customer {
        id
        name
        city
        buyerReference
        publicSector
        paymentTermsDays
        vatId
        countryCode
      }
      lines {
        id
        productId
        name
        description
        quantity
        unitCode
        unitPrice
        vatCategory
        vatRate
      }
      issues {
        ruleId
        field
        message
        hint
      }
    }
    organization {
      id
      paymentTermsDays
      smallBusiness
    }
  }
`);

const ORGANIZATION_DEFAULTS = graphql(`
  query EditorDefaults {
    organization {
      id
      paymentTermsDays
      smallBusiness
      onboardedAt
    }
  }
`);

const CREATE = graphql(`
  mutation CreateInvoiceDraft($input: InvoiceInput!) {
    createInvoice(input: $input) {
      __typename
      ... on Invoice {
        id
        status
        issues {
          ruleId
          field
          message
          hint
        }
      }
      ... on InvoiceValidationFailed {
        message
        issues {
          ruleId
          field
          message
        }
      }
      ... on InvoiceNotEditable {
        message
        status
      }
    }
  }
`);

const UPDATE = graphql(`
  mutation UpdateInvoiceDraft($id: ID!, $input: InvoiceInput!) {
    updateDraftInvoice(id: $id, input: $input) {
      __typename
      ... on Invoice {
        id
        status
        issues {
          ruleId
          field
          message
          hint
        }
      }
      ... on InvoiceValidationFailed {
        message
        issues {
          ruleId
          field
          message
        }
      }
      ... on InvoiceNotEditable {
        message
        status
      }
    }
  }
`);

const FINALIZE = graphql(`
  mutation FinalizeFromEditor($id: ID!) {
    finalizeInvoice(id: $id) {
      __typename
      ... on Invoice {
        id
        number
        status
      }
      ... on InvoiceValidationFailed {
        message
        issues {
          ruleId
          field
          message
          hint
        }
      }
      ... on NumberingConflict {
        message
        conflictingNumber: number
      }
      ... on InvoiceNotEditable {
        message
        status
      }
    }
  }
`);

/** The tax choices of the editor, as EN 16931 VAT category and rate. */
export const TAX_OPTIONS = [
  { key: 'S19', category: 'S', rate: '19' },
  { key: 'S7', category: 'S', rate: '7' },
  { key: 'AE', category: 'AE', rate: '0' },
  { key: 'K', category: 'K', rate: '0' },
  { key: 'E', category: 'E', rate: '0' },
  { key: 'Z', category: 'Z', rate: '0' },
  { key: 'O', category: 'O', rate: '0' },
] as const;

const taxKeyOf = (category: string, rate: string) =>
  category === 'S' ? `S${Number(rate)}` : category;
const taxOf = (key: string) => {
  const option = TAX_OPTIONS.find((entry) => entry.key === key);
  if (option) return { category: option.category, rate: option.rate };
  return { category: 'S', rate: key.replace(/^S/, '') || '19' };
};

interface LineValues {
  productId: string | null;
  name: string;
  description: string;
  quantity: string;
  unitCode: string;
  unitPrice: string;
  tax: string;
}

interface FormValues {
  customer: CustomerOption | null;
  issueDate: string;
  dueDate: string;
  deliveryDate: string;
  servicePeriodStart: string;
  servicePeriodEnd: string;
  buyerReference: string;
  purchaseOrderReference: string;
  note: string;
  paymentTerms: string;
  lines: LineValues[];
}

type Issue = { ruleId: string; field?: string | null; message: string; hint?: string | null };

const emptyLine = (tax = 'S19'): LineValues => ({
  productId: null,
  name: '',
  description: '',
  quantity: '1',
  unitCode: 'C62',
  unitPrice: '',
  tax,
});

export function InvoiceEditorPage() {
  const { id } = useParams();
  const { t } = useTranslation();
  const existing = useQuery(DRAFT, {
    variables: { id: id ?? '' },
    skip: !id,
    fetchPolicy: 'network-only',
  });
  const defaults = useQuery(ORGANIZATION_DEFAULTS, { skip: Boolean(id) });

  if (id && existing.loading && !existing.data) return <Skeleton className="h-[30rem] w-full" />;
  if (id && (existing.error || !existing.data))
    return <ErrorNotice title={t('errors.loadFailed')} />;
  if (!id && defaults.loading && !defaults.data) return <Skeleton className="h-[30rem] w-full" />;

  const invoice = existing.data?.invoice;
  if (invoice && invoice.status !== 'DRAFT') {
    return (
      <ErrorNotice
        title={t('editor.notEditable')}
        text={t('editor.notEditableText')}
        action={
          <Link className="font-medium text-accent" to={`/invoices/${invoice.id}`}>
            {t('editor.openInvoice')}
          </Link>
        }
      />
    );
  }
  const organization = existing.data?.organization ?? defaults.data?.organization;
  const terms = organization?.paymentTermsDays ?? 14;
  const defaultTax = organization?.smallBusiness ? 'E' : 'S19';
  const initial: FormValues = invoice
    ? {
        customer: invoice.customer,
        issueDate: invoice.issueDate,
        dueDate: invoice.dueDate ?? '',
        deliveryDate: invoice.deliveryDate ?? '',
        servicePeriodStart: invoice.servicePeriodStart ?? '',
        servicePeriodEnd: invoice.servicePeriodEnd ?? '',
        buyerReference: invoice.buyerReference ?? '',
        purchaseOrderReference: invoice.purchaseOrderReference ?? '',
        note: invoice.note ?? '',
        paymentTerms: invoice.paymentTerms ?? '',
        lines: invoice.lines.map((line) => ({
          productId: line.productId ?? null,
          name: line.name,
          description: line.description ?? '',
          quantity: line.quantity,
          unitCode: line.unitCode,
          unitPrice: line.unitPrice,
          tax: taxKeyOf(line.vatCategory, line.vatRate),
        })),
      }
    : {
        customer: null,
        issueDate: todayIso(),
        dueDate: addDaysIso(todayIso(), terms),
        deliveryDate: todayIso(),
        servicePeriodStart: '',
        servicePeriodEnd: '',
        buyerReference: '',
        purchaseOrderReference: '',
        note: '',
        paymentTerms: '',
        lines: [emptyLine(defaultTax)],
      };
  return (
    <Editor
      key={invoice?.id ?? 'new'}
      invoiceId={invoice?.id ?? null}
      type={invoice?.type ?? 'INVOICE'}
      initial={initial}
      initialIssues={invoice?.issues ?? []}
      defaultTax={defaultTax}
      terms={terms}
      onboarded={Boolean(defaults.data?.organization.onboardedAt ?? true)}
    />
  );
}

function Editor({
  invoiceId,
  type,
  initial,
  initialIssues,
  defaultTax,
  terms,
  onboarded,
}: {
  invoiceId: string | null;
  type: string;
  initial: FormValues;
  initialIssues: Issue[];
  defaultTax: string;
  terms: number;
  onboarded: boolean;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const navigate = useNavigate();
  const { canWrite } = useAuth();
  const [id, setId] = useState(invoiceId);
  const [issues, setIssues] = useState<Issue[]>(initialIssues);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>(
    invoiceId ? 'saved' : 'idle',
  );
  const [confirmFinalize, setConfirmFinalize] = useState(false);
  const [focusedLine, setFocusedLine] = useState<number | null>(null);
  const [create] = useMutation(CREATE);
  const [update] = useMutation(UPDATE);
  const [finalize, finalizing] = useMutation(FINALIZE);

  const form = useForm<FormValues>({
    defaultValues: {
      ...initial,
      lines: initial.lines.map((line) => ({
        ...line,
        quantity: decimalForInput(line.quantity, locale),
        unitPrice: formatDecimal(line.unitPrice, locale, 2),
      })),
    },
  });
  const lines = useFieldArray({ control: form.control, name: 'lines' });
  const values = useWatch({ control: form.control }) as FormValues;

  /** Converts the form into the API input; returns field errors for unreadable numbers. */
  const toInput = useCallback(
    (current: FormValues): { input: InvoiceInput | null; errors: Record<string, string> } => {
      const errors: Record<string, string> = {};
      if (!current.customer) errors.customer = t('editor.errors.customer');
      const outLines = current.lines.map((line, index) => {
        const quantity = parseDecimalInput(line.quantity, locale);
        const price = parseDecimalInput(line.unitPrice, locale);
        if (quantity === null) errors[`lines.${index}.quantity`] = t('validation.number');
        if (price === null) errors[`lines.${index}.unitPrice`] = t('validation.number');
        if (!line.name.trim()) errors[`lines.${index}.name`] = t('validation.required');
        const tax = taxOf(line.tax);
        return {
          productId: line.productId,
          name: line.name.trim() || '–',
          description: line.description.trim() || null,
          quantity: quantity ?? '0',
          unitCode: line.unitCode,
          unitPrice: price ?? '0',
          vatCategory: tax.category,
          vatRate: tax.rate,
        };
      });
      if (!current.customer) return { input: null, errors };
      return {
        errors,
        input: {
          customerId: current.customer.id,
          issueDate: current.issueDate,
          dueDate: current.dueDate || null,
          deliveryDate: current.deliveryDate || null,
          servicePeriodStart: current.servicePeriodStart || null,
          servicePeriodEnd: current.servicePeriodEnd || null,
          currency: 'EUR',
          buyerReference: current.buyerReference.trim() || null,
          purchaseOrderReference: current.purchaseOrderReference.trim() || null,
          note: current.note.trim() || null,
          paymentTerms: current.paymentTerms.trim() || null,
          lines: outLines,
        },
      };
    },
    [locale, t],
  );

  const { errors: localErrors } = toInput(values);

  /** Live totals with the same EN 16931 calculation as the server. */
  const totals = useMemo(() => {
    const draft: InvoiceDraft = {
      number: '',
      issueDate: values.issueDate,
      typeCode: '380',
      currency: 'EUR',
      notes: [],
      process: { specificationIdentifier: '' },
      precedingInvoices: [],
      seller: { name: '', identifiers: [], address: { countryCode: 'DE' } },
      buyer: { name: '', address: { countryCode: 'DE' } },
      allowances: [],
      charges: [],
      supportingDocuments: [],
      lines: values.lines.map((line, index) => {
        const tax = taxOf(line.tax);
        return {
          id: String(index + 1),
          quantity: parseDecimalInput(line.quantity ?? '', locale) ?? '0',
          unitCode: line.unitCode,
          allowances: [],
          charges: [],
          price: { netPrice: parseDecimalInput(line.unitPrice ?? '', locale) ?? '0' },
          vat: {
            category: tax.category as VatCategoryCode,
            ...(tax.category !== 'O' && { rate: tax.rate }),
          },
          item: { name: line.name, classifications: [], attributes: [] },
        };
      }),
    };
    try {
      return calculateTotals(draft);
    } catch {
      return null;
    }
  }, [values, locale]);

  // Autosave: 1.2 s after the last change, only with a customer and readable numbers.
  const firstRender = useRef(true);
  const saving = useRef(false);
  const save = useCallback(async (): Promise<string | null> => {
    const { input, errors } = toInput(form.getValues());
    if (!input || Object.keys(errors).length > 0 || saving.current) return id;
    saving.current = true;
    setSaveState('saving');
    try {
      const result = id
        ? (await update({ variables: { id, input } })).data?.updateDraftInvoice
        : (await create({ variables: { input } })).data?.createInvoice;
      if (result?.__typename === 'Invoice') {
        setIssues(result.issues);
        setSaveState('saved');
        if (!id) {
          setId(result.id);
          navigate(`/invoices/${result.id}/edit`, { replace: true });
        }
        return result.id;
      }
      setSaveState('error');
      if (result?.__typename === 'InvoiceValidationFailed') setIssues(result.issues);
      return id;
    } catch {
      setSaveState('error');
      return id;
    } finally {
      saving.current = false;
    }
  }, [create, form, id, navigate, toInput, update]);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return undefined;
    }
    if (!canWrite) return undefined;
    setSaveState((state) => (state === 'saving' ? state : 'idle'));
    const timer = setTimeout(() => void save(), 1200);
    return () => clearTimeout(timer);
  }, [values, canWrite, save]);

  // Keyboard shortcuts: Ctrl/Cmd+Enter adds a line, Ctrl/Cmd+S saves.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.key === 'Enter') {
        event.preventDefault();
        lines.append(emptyLine(defaultTax), { shouldFocus: true });
      } else if (mod && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void save();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lines, save, defaultTax]);

  const onCustomerChange = (customer: CustomerOption) => {
    form.setValue('customer', customer, { shouldDirty: true });
    if (!form.getValues('buyerReference') && customer.buyerReference) {
      form.setValue('buyerReference', customer.buyerReference, { shouldDirty: true });
    }
    const days = customer.paymentTermsDays ?? terms;
    form.setValue('dueDate', addDaysIso(form.getValues('issueDate'), days), { shouldDirty: true });
    // A foreign customer with a VAT ID suggests reverse charge, but the choice stays with the user.
  };

  const runFinalize = async () => {
    const savedId = await save();
    if (!savedId) return;
    const result = (await finalize({ variables: { id: savedId } })).data?.finalizeInvoice;
    setConfirmFinalize(false);
    if (result?.__typename === 'Invoice') {
      toast.success(t('editor.finalized', { number: result.number }));
      navigate(`/invoices/${result.id}`);
    } else if (result?.__typename === 'InvoiceValidationFailed') {
      setIssues(result.issues);
      toast.error(t('editor.finalizeBlocked'));
    } else if (result) {
      toast.error(result.message);
    }
  };

  const issueFor = (path: string) =>
    issues.find((issue) => issue.field === path || issue.field?.startsWith(`${path}.`));
  const lineIssue = (index: number) =>
    issues.find((issue) => issue.field?.startsWith(`lines.${index}`));
  const sellerIssues = issues.filter(
    (issue) => issue.field?.startsWith('seller') || issue.field?.startsWith('payment'),
  );
  const buyerIssues = issues.filter((issue) => issue.field?.startsWith('buyer.'));
  const blocking = issues.length > 0 || Object.keys(localErrors).length > 0;
  const fieldError = (path: string) => localErrors[path] ?? issueFor(path)?.message;
  const money = (cents: number) => formatMoney(cents, 'EUR', locale);

  return (
    <>
      <PageHeader
        title={
          id
            ? type === 'CREDIT_NOTE'
              ? t('editor.editCreditNote')
              : t('editor.editDraft')
            : t('editor.newInvoice')
        }
        description={
          <span className="inline-flex items-center gap-2" aria-live="polite">
            {saveState === 'saving' && t('editor.saving')}
            {saveState === 'saved' && t('editor.saved')}
            {saveState === 'idle' && (id ? t('editor.unsaved') : t('editor.notSavedYet'))}
            {saveState === 'error' && (
              <span className="text-invalid">{t('editor.saveFailed')}</span>
            )}
          </span>
        }
        actions={
          canWrite && (
            <>
              <Button onClick={() => void save()} disabled={!values.customer}>
                {t('editor.saveDraft')}
              </Button>
              <Button
                variant="primary"
                disabled={blocking || !values.customer || saveState === 'saving'}
                onClick={() => setConfirmFinalize(true)}
              >
                {t('editor.finalize')}
              </Button>
            </>
          )
        }
      />

      {!onboarded && (
        <div className="mb-5 rounded-md border border-accent/30 bg-accent-soft px-4 py-3 text-sm">
          {t('editor.completeSettings')}{' '}
          <Link className="font-medium text-accent underline" to="/onboarding">
            {t('editor.completeSettingsAction')}
          </Link>
        </div>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-6">
          <Panel title={t('editor.recipient')}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label={t('editor.customer')}
                required
                error={fieldError('customer') ?? buyerIssues[0]?.message}
                className="sm:col-span-2"
              >
                {(props) => (
                  <CustomerPicker
                    id={props.id}
                    value={values.customer}
                    onChange={onCustomerChange}
                    invalid={props['aria-invalid']}
                  />
                )}
              </Field>
              <Field
                label={t('editor.buyerReference')}
                hint={
                  values.customer?.publicSector
                    ? t('editor.buyerReferencePublic')
                    : t('editor.buyerReferenceHint')
                }
                error={issueFor('buyerReference')?.message}
                required
              >
                {(props) => (
                  <Input
                    {...props}
                    {...form.register('buyerReference')}
                    placeholder={values.customer?.buyerReference ?? ''}
                  />
                )}
              </Field>
              <Field label={t('editor.orderNumber')}>
                {(props) => <Input {...props} {...form.register('purchaseOrderReference')} />}
              </Field>
            </div>
          </Panel>

          <Panel title={t('editor.dates')}>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={t('editor.issueDate')} required>
                {(props) => <Input type="date" {...props} {...form.register('issueDate')} />}
              </Field>
              <Field
                label={t('editor.deliveryDate')}
                hint={t('editor.deliveryDateHint')}
                error={issueFor('delivery')?.message}
              >
                {(props) => <Input type="date" {...props} {...form.register('deliveryDate')} />}
              </Field>
              <Field label={t('editor.dueDate')}>
                {(props) => <Input type="date" {...props} {...form.register('dueDate')} />}
              </Field>
              <Field label={t('editor.servicePeriodStart')}>
                {(props) => (
                  <Input type="date" {...props} {...form.register('servicePeriodStart')} />
                )}
              </Field>
              <Field label={t('editor.servicePeriodEnd')}>
                {(props) => <Input type="date" {...props} {...form.register('servicePeriodEnd')} />}
              </Field>
            </div>
          </Panel>

          <Panel
            title={t('editor.lines')}
            actions={
              <span className="hidden text-xs text-muted sm:inline">
                <Kbd>Ctrl</Kbd> + <Kbd>Enter</Kbd> {t('editor.shortcutAddLine')}
              </span>
            }
          >
            <ol className="space-y-4">
              {lines.fields.map((field, index) => {
                const lineError = lineIssue(index);
                const net = totals?.lineNetAmounts[index]?.amount;
                return (
                  <li
                    key={field.id}
                    className={clsx(
                      'rounded-md border p-3 sm:p-4',
                      lineError ? 'border-invalid/60' : 'border-rule',
                    )}
                  >
                    <div className="grid gap-3 sm:grid-cols-12">
                      <div className="relative sm:col-span-12 lg:col-span-5">
                        <Field
                          label={t('editor.lineName', { position: index + 1 })}
                          error={localErrors[`lines.${index}.name`] ?? lineError?.message}
                        >
                          {(props) => (
                            <Input
                              {...props}
                              {...form.register(`lines.${index}.name`)}
                              autoComplete="off"
                              onFocus={() => setFocusedLine(index)}
                              onBlur={(event) => {
                                void form.register(`lines.${index}.name`).onBlur(event);
                                setFocusedLine(null);
                              }}
                            />
                          )}
                        </Field>
                        <ProductSuggestions
                          visible={focusedLine === index}
                          query={values.lines[index]?.name ?? ''}
                          onChoose={(product) => {
                            form.setValue(
                              `lines.${index}`,
                              {
                                productId: product.id,
                                name: product.name,
                                description: product.description ?? '',
                                quantity: values.lines[index]?.quantity || '1',
                                unitCode: product.unitCode,
                                unitPrice: formatDecimal(product.unitPrice, locale, 2),
                                tax: taxKeyOf(product.vatCategory, product.vatRate),
                              },
                              { shouldDirty: true },
                            );
                            setFocusedLine(null);
                          }}
                        />
                      </div>
                      <Field
                        label={t('editor.quantity')}
                        error={localErrors[`lines.${index}.quantity`]}
                        className="sm:col-span-3 lg:col-span-2"
                      >
                        {(props) => (
                          <Input
                            inputMode="decimal"
                            className="num text-right"
                            {...props}
                            {...form.register(`lines.${index}.quantity`)}
                          />
                        )}
                      </Field>
                      <Field label={t('editor.unit')} className="sm:col-span-3 lg:col-span-3">
                        {(props) => (
                          <Select {...props} {...form.register(`lines.${index}.unitCode`)}>
                            {UNIT_CODES.map((code) => (
                              <option key={code} value={code}>
                                {t(`units.${code}`)}
                              </option>
                            ))}
                          </Select>
                        )}
                      </Field>
                      <Field
                        label={t('editor.unitPrice')}
                        error={localErrors[`lines.${index}.unitPrice`]}
                        className="sm:col-span-3 lg:col-span-2"
                      >
                        {(props) => (
                          <Input
                            inputMode="decimal"
                            className="num text-right"
                            placeholder="0,00"
                            {...props}
                            {...form.register(`lines.${index}.unitPrice`)}
                          />
                        )}
                      </Field>
                      <Field label={t('editor.tax')} className="sm:col-span-6 lg:col-span-5">
                        {(props) => (
                          <Select {...props} {...form.register(`lines.${index}.tax`)}>
                            {TAX_OPTIONS.map((option) => (
                              <option key={option.key} value={option.key}>
                                {t(`vatCategory.option.${option.key}`)}
                              </option>
                            ))}
                          </Select>
                        )}
                      </Field>
                      <Field
                        label={t('editor.description')}
                        className="sm:col-span-6 lg:col-span-7"
                      >
                        {(props) => (
                          <Input {...props} {...form.register(`lines.${index}.description`)} />
                        )}
                      </Field>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-3">
                      <div className="flex gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={t('editor.moveUp')}
                          disabled={index === 0}
                          onClick={() => lines.move(index, index - 1)}
                          icon={<ArrowUp className="h-4 w-4" aria-hidden />}
                        />
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={t('editor.moveDown')}
                          disabled={index === lines.fields.length - 1}
                          onClick={() => lines.move(index, index + 1)}
                          icon={<ArrowDown className="h-4 w-4" aria-hidden />}
                        />
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={t('editor.removeLine')}
                          disabled={lines.fields.length === 1}
                          onClick={() => lines.remove(index)}
                          icon={<Trash2 className="h-4 w-4" aria-hidden />}
                        />
                      </div>
                      <p className="num text-sm">
                        <span className="text-muted">{t('editor.lineTotal')} </span>
                        <span className="font-medium">{net === undefined ? '–' : money(net)}</span>
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
            <Button
              className="mt-4"
              icon={<Plus className="h-4 w-4" aria-hidden />}
              onClick={() => lines.append(emptyLine(defaultTax), { shouldFocus: true })}
            >
              {t('editor.addLine')}
            </Button>
          </Panel>

          <Panel title={t('editor.texts')}>
            <div className="grid gap-4">
              <Field label={t('editor.note')} hint={t('editor.noteHint')}>
                {(props) => <Textarea rows={3} {...props} {...form.register('note')} />}
              </Field>
              <Field label={t('editor.paymentTerms')} hint={t('editor.paymentTermsHint')}>
                {(props) => <Textarea rows={2} {...props} {...form.register('paymentTerms')} />}
              </Field>
            </div>
          </Panel>
        </div>

        <aside className="space-y-6 xl:sticky xl:top-6 xl:self-start">
          <Panel title={t('editor.totals')}>
            {totals ? (
              <dl className="space-y-1.5 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted">{t('invoice.netTotal')}</dt>
                  <dd className="num">{money(totals.totals.totalWithoutVat.amount)}</dd>
                </div>
                {totals.vatBreakdown.map((entry) => (
                  <div
                    key={`${entry.category}-${entry.rate}`}
                    className="flex justify-between gap-3"
                  >
                    <dt className="text-muted">
                      {entry.category === 'S' || entry.category === 'Z'
                        ? t('editor.vatRate', { rate: formatDecimal(entry.rate ?? '0', locale) })
                        : t(`vatCategory.short.${entry.category}`)}
                    </dt>
                    <dd className="num">{money(entry.taxAmount.amount)}</dd>
                  </div>
                ))}
                <div className="flex justify-between border-t border-rule pt-2 text-base font-semibold">
                  <dt>{t('invoice.grossTotal')}</dt>
                  <dd className="num">{money(totals.totals.totalWithVat.amount)}</dd>
                </div>
              </dl>
            ) : (
              <p className="text-sm text-muted">{t('editor.totalsUnavailable')}</p>
            )}
          </Panel>

          <Panel title={t('editor.check')}>
            {issues.length === 0 && Object.keys(localErrors).length === 0 ? (
              <p className="flex items-start gap-2 text-sm text-valid">
                <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                {id ? t('editor.readyToFinalize') : t('editor.checkAfterSave')}
              </p>
            ) : (
              <ul className="space-y-3 text-sm">
                {Object.entries(localErrors).map(([path, message]) => (
                  <li key={path} className="flex gap-2">
                    <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-invalid" aria-hidden />
                    <span>{message}</span>
                  </li>
                ))}
                {issues.map((issue, index) => (
                  <li key={`${issue.ruleId}-${index}`} className="flex gap-2">
                    <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-invalid" aria-hidden />
                    <span>
                      {issue.message}
                      {issue.hint && <span className="mt-0.5 block text-muted">{issue.hint}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {sellerIssues.length > 0 && (
              <Link
                to="/settings"
                className="mt-4 inline-block text-sm font-medium text-accent hover:underline"
              >
                {t('editor.openSettings')}
              </Link>
            )}
          </Panel>
          <p className="px-1 text-xs text-muted">
            <Kbd>Ctrl</Kbd> + <Kbd>S</Kbd> {t('editor.shortcutSave')}
          </p>
        </aside>
      </div>

      <ConfirmDialog
        open={confirmFinalize}
        onOpenChange={setConfirmFinalize}
        title={type === 'CREDIT_NOTE' ? t('editor.confirmCreditTitle') : t('editor.confirmTitle')}
        text={t('editor.confirmText')}
        confirmLabel={t('editor.finalize')}
        loading={finalizing.loading}
        onConfirm={() => void runFinalize()}
      />
    </>
  );
}
