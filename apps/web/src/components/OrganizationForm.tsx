import { useMutation, useQuery } from '@apollo/client';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  DEFAULT_EXEMPTION_TEXTS,
  formatInvoiceNumber,
  organizationSettingsSchema,
} from '@erechnung/shared';
import type { ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { z } from 'zod';
import { graphql } from '../gql';
import { useAuth } from '../lib/auth';
import {
  Button,
  Checkbox,
  ErrorNotice,
  Field,
  Input,
  Panel,
  Skeleton,
  Textarea,
} from './ui/primitives';

export const ORGANIZATION_QUERY = graphql(`
  query OrganizationSettings {
    organization {
      id
      name
      street
      addressLine2
      postCode
      city
      countryCode
      vatId
      taxNumber
      registrationId
      legalInfo
      email
      phone
      contactName
      iban
      bic
      bankName
      invoiceNumberFormat
      creditNoteNumberFormat
      numberingResetsYearly
      paymentTermsDays
      smallBusiness
      smallBusinessText
      reverseChargeText
      intraCommunityText
      onboardedAt
    }
  }
`);

const UPDATE = graphql(`
  mutation UpdateOrganizationSettings($input: OrganizationSettingsInput!) {
    updateOrganizationSettings(input: $input) {
      id
      name
      onboardedAt
      city
      iban
      invoiceNumberFormat
    }
  }
`);

type FormInput = z.input<typeof organizationSettingsSchema>;

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <fieldset className="grid gap-x-8 gap-y-4 border-t border-rule py-6 first:border-t-0 first:pt-0 md:grid-cols-[14rem_1fr]">
      <legend className="sr-only">{title}</legend>
      <div>
        <h3 className="font-semibold">{title}</h3>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

/** Company master data; used by onboarding and settings. */
export function OrganizationForm({
  onSaved,
  submitLabel,
  sections = 'all',
}: {
  onSaved?: () => void;
  submitLabel?: string;
  sections?: 'all' | 'onboarding';
}) {
  const { t } = useTranslation();
  const { canWrite } = useAuth();
  const { data, loading, error } = useQuery(ORGANIZATION_QUERY);
  const [save, saving] = useMutation(UPDATE);

  if (loading && !data) return <Skeleton className="h-96 w-full" />;
  if (error || !data) return <ErrorNotice title={t('errors.loadFailed')} />;

  const org = data.organization;
  return (
    <SettingsForm
      key={org.id}
      defaults={{
        name: org.name,
        street: org.street ?? '',
        addressLine2: org.addressLine2 ?? '',
        postCode: org.postCode ?? '',
        city: org.city ?? '',
        countryCode: org.countryCode,
        vatId: org.vatId ?? '',
        taxNumber: org.taxNumber ?? '',
        registrationId: org.registrationId ?? '',
        legalInfo: org.legalInfo ?? '',
        email: org.email ?? '',
        phone: org.phone ?? '',
        contactName: org.contactName ?? '',
        iban: org.iban ?? '',
        bic: org.bic ?? '',
        bankName: org.bankName ?? '',
        invoiceNumberFormat: org.invoiceNumberFormat,
        creditNoteNumberFormat: org.creditNoteNumberFormat,
        numberingResetsYearly: org.numberingResetsYearly,
        paymentTermsDays: org.paymentTermsDays,
        smallBusiness: org.smallBusiness,
        smallBusinessText: org.smallBusinessText ?? '',
        reverseChargeText: org.reverseChargeText ?? '',
        intraCommunityText: org.intraCommunityText ?? '',
      }}
      readOnly={!canWrite}
      saving={saving.loading}
      sections={sections}
      submitLabel={submitLabel ?? t('common.save')}
      onSubmit={async (values) => {
        const input = organizationSettingsSchema.parse(values);
        await save({ variables: { input: { ...input, vatId: input.vatId || null } } });
        toast.success(t('settings.saved'));
        onSaved?.();
      }}
    />
  );
}

function SettingsForm({
  defaults,
  readOnly,
  saving,
  submitLabel,
  sections,
  onSubmit,
}: {
  defaults: FormInput;
  readOnly: boolean;
  saving: boolean;
  submitLabel: string;
  sections: 'all' | 'onboarding';
  onSubmit: (values: FormInput) => Promise<void>;
}) {
  const { t } = useTranslation();
  const form = useForm<FormInput>({
    resolver: zodResolver(organizationSettingsSchema),
    defaultValues: defaults,
  });
  const errors = form.formState.errors;
  const text = (
    name: keyof FormInput,
    label: string,
    options: {
      required?: boolean;
      hint?: string;
      type?: string;
      autoComplete?: string;
      className?: string;
    } = {},
  ) => (
    <Field
      label={label}
      required={options.required}
      hint={options.hint}
      error={
        errors[name]?.message
          ? t('validation.invalid', { message: errors[name]?.message })
          : undefined
      }
      className={options.className}
    >
      {(props) => (
        <Input
          type={options.type ?? 'text'}
          autoComplete={options.autoComplete}
          disabled={readOnly}
          {...props}
          {...form.register(name)}
        />
      )}
    </Field>
  );
  const invoiceFormat = form.watch('invoiceNumberFormat') ?? '';
  const preview = (() => {
    try {
      return formatInvoiceNumber(
        invoiceFormat,
        { year: new Date().getFullYear(), month: new Date().getMonth() + 1 },
        42,
      );
    } catch {
      return '–';
    }
  })();

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
      <Panel>
        <Section title={t('settings.company')} description={t('settings.companyHint')}>
          {text('name', t('settings.legalName'), {
            required: true,
            autoComplete: 'organization',
            className: 'sm:col-span-2',
          })}
          {text('street', t('settings.street'), { required: true, autoComplete: 'address-line1' })}
          {text('addressLine2', t('settings.addressLine2'), { autoComplete: 'address-line2' })}
          {text('postCode', t('settings.postCode'), {
            required: true,
            autoComplete: 'postal-code',
          })}
          {text('city', t('settings.city'), { required: true, autoComplete: 'address-level2' })}
          {text('countryCode', t('settings.country'), { hint: t('settings.countryHint') })}
        </Section>
        <Section title={t('settings.tax')} description={t('settings.taxHint')}>
          {text('vatId', t('settings.vatId'), { hint: t('settings.vatIdHint') })}
          {text('taxNumber', t('settings.taxNumber'))}
          {text('registrationId', t('settings.registrationId'), {
            hint: t('settings.registrationIdHint'),
          })}
          {text('legalInfo', t('settings.legalInfo'), { hint: t('settings.legalInfoHint') })}
        </Section>
        <Section title={t('settings.contact')} description={t('settings.contactHint')}>
          {text('contactName', t('settings.contactName'), { required: true, autoComplete: 'name' })}
          {text('phone', t('settings.phone'), { required: true, type: 'tel', autoComplete: 'tel' })}
          {text('email', t('settings.email'), {
            required: true,
            type: 'email',
            autoComplete: 'email',
            hint: t('settings.emailHint'),
          })}
        </Section>
        <Section title={t('settings.bank')} description={t('settings.bankHint')}>
          {text('iban', t('settings.iban'), { required: true, className: 'sm:col-span-2' })}
          {text('bic', t('settings.bic'))}
          {text('bankName', t('settings.bankName'))}
        </Section>
        {sections === 'all' && (
          <>
            <Section title={t('settings.numbering')} description={t('settings.numberingHint')}>
              {text('invoiceNumberFormat', t('settings.invoiceNumberFormat'), {
                hint: t('settings.numberPreview', { number: preview }),
              })}
              {text('creditNoteNumberFormat', t('settings.creditNoteNumberFormat'))}
              <Field
                label={t('settings.paymentTermsDays')}
                error={errors.paymentTermsDays && t('validation.number')}
              >
                {(props) => (
                  <Input
                    type="number"
                    min={0}
                    max={365}
                    disabled={readOnly}
                    {...props}
                    {...form.register('paymentTermsDays', { valueAsNumber: true })}
                  />
                )}
              </Field>
              <div className="flex items-end pb-2">
                <Checkbox
                  label={t('settings.resetsYearly')}
                  disabled={readOnly}
                  {...form.register('numberingResetsYearly')}
                />
              </div>
            </Section>
            <Section title={t('settings.taxTexts')} description={t('settings.taxTextsHint')}>
              <div className="sm:col-span-2">
                <Checkbox
                  label={t('settings.smallBusiness')}
                  disabled={readOnly}
                  {...form.register('smallBusiness')}
                />
              </div>
              <Field label={t('settings.smallBusinessText')} className="sm:col-span-2">
                {(props) => (
                  <Textarea
                    rows={2}
                    placeholder={DEFAULT_EXEMPTION_TEXTS.smallBusiness.de}
                    disabled={readOnly}
                    {...props}
                    {...form.register('smallBusinessText')}
                  />
                )}
              </Field>
              <Field label={t('settings.reverseChargeText')} className="sm:col-span-2">
                {(props) => (
                  <Textarea
                    rows={2}
                    placeholder={DEFAULT_EXEMPTION_TEXTS.reverseCharge.de}
                    disabled={readOnly}
                    {...props}
                    {...form.register('reverseChargeText')}
                  />
                )}
              </Field>
              <Field label={t('settings.intraCommunityText')} className="sm:col-span-2">
                {(props) => (
                  <Textarea
                    rows={2}
                    placeholder={DEFAULT_EXEMPTION_TEXTS.intraCommunity.de}
                    disabled={readOnly}
                    {...props}
                    {...form.register('intraCommunityText')}
                  />
                )}
              </Field>
            </Section>
          </>
        )}
      </Panel>
      {!readOnly && (
        <div className="mt-4 flex justify-end">
          <Button type="submit" variant="primary" loading={saving}>
            {submitLabel}
          </Button>
        </div>
      )}
    </form>
  );
}
