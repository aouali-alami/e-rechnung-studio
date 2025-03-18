import { z } from 'zod';

/**
 * Input schemas shared by the API (REST + GraphQL) and the web forms.
 * Amounts are integer cents; quantities, prices and rates are decimal strings.
 */

export const MEMBER_ROLES = ['OWNER', 'ACCOUNTANT', 'VIEWER'] as const;
export type MemberRoleValue = (typeof MEMBER_ROLES)[number];

/** VAT categories offered in the editor (EN 16931 / UNCL 5305 codes). */
export const EDITOR_VAT_CATEGORIES = ['S', 'AE', 'K', 'E', 'Z', 'O'] as const;
export type EditorVatCategory = (typeof EDITOR_VAT_CATEGORIES)[number];

const decimalString = (message = 'Enter a number') =>
  z
    .string()
    .trim()
    .regex(/^-?\d{1,13}(\.\d{1,6})?$/, message);

const optionalText = (max = 500) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((value) => (value === '' || value === undefined ? null : value));

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD');

export const countryCode = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{2}$/, 'Use a two-letter country code');

/** VAT ID starting with an ISO 3166-1 country code (BR-CO-9); Greece uses EL. */
export const vatId = z
  .string()
  .trim()
  .toUpperCase()
  .transform((value) => value.replace(/\s+/g, ''))
  .pipe(
    z
      .string()
      .regex(/^[A-Z]{2}[A-Z0-9+*.]{2,13}$/, 'Start with the country code, e.g. DE123456789'),
  );

export const signUpSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8, 'At least 8 characters').max(200),
  organizationName: z.string().trim().min(1).max(200),
  locale: z.enum(['de', 'en']).default('de'),
});
export type SignUpInput = z.infer<typeof signUpSchema>;

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
  organizationId: z.string().uuid().optional(),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const acceptInvitationSchema = z.object({
  token: z.string().min(20),
  name: z.string().trim().min(1).max(120),
  password: z.string().min(8).max(200),
});

/** Placeholders: {YYYY}, {YY}, {MM}, {SEQ} or {SEQ:n} for zero padding to n digits. */
export const numberFormat = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .refine((value) => /\{SEQ(:\d{1,2})?\}/.test(value), 'The format needs a {SEQ} placeholder')
  .refine(
    (value) => !/\{(?!YYYY\}|YY\}|MM\}|SEQ(:\d{1,2})?\})[^}]*\}/.test(value),
    'Unknown placeholder',
  );

export const organizationSettingsSchema = z.object({
  name: z.string().trim().min(1).max(200),
  street: optionalText(200),
  addressLine2: optionalText(200),
  postCode: optionalText(20),
  city: optionalText(100),
  countryCode: countryCode.default('DE'),
  vatId: vatId.optional().nullable(),
  taxNumber: optionalText(40),
  registrationId: optionalText(100),
  legalInfo: optionalText(500),
  email: z
    .string()
    .trim()
    .email()
    .optional()
    .nullable()
    .or(z.literal('').transform(() => null)),
  phone: optionalText(40),
  contactName: optionalText(120),
  iban: z
    .string()
    .trim()
    .toUpperCase()
    .transform((value) => value.replace(/\s+/g, ''))
    .pipe(z.string().regex(/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/, 'Enter a valid IBAN'))
    .optional()
    .nullable()
    .or(z.literal('').transform(() => null)),
  bic: optionalText(11),
  bankName: optionalText(120),
  invoiceNumberFormat: numberFormat.default('RE-{YYYY}-{SEQ:5}'),
  creditNoteNumberFormat: numberFormat.default('GS-{YYYY}-{SEQ:5}'),
  numberingResetsYearly: z.boolean().default(true),
  paymentTermsDays: z.number().int().min(0).max(365).default(14),
  smallBusiness: z.boolean().default(false),
  smallBusinessText: optionalText(500),
  reverseChargeText: optionalText(500),
  intraCommunityText: optionalText(500),
});
export type OrganizationSettingsInput = z.infer<typeof organizationSettingsSchema>;

export const customerSchema = z.object({
  customerNumber: optionalText(40),
  name: z.string().trim().min(1, 'Required').max(200),
  contactName: optionalText(120),
  email: z
    .string()
    .trim()
    .email()
    .optional()
    .nullable()
    .or(z.literal('').transform(() => null)),
  phone: optionalText(40),
  street: optionalText(200),
  addressLine2: optionalText(200),
  postCode: optionalText(20),
  city: optionalText(100),
  countryCode: countryCode.default('DE'),
  vatId: vatId
    .optional()
    .nullable()
    .or(z.literal('').transform(() => null)),
  /** BT-10 buyer reference; the Leitweg-ID for public sector customers. */
  buyerReference: optionalText(200),
  electronicAddress: optionalText(200),
  electronicAddressScheme: optionalText(10),
  publicSector: z.boolean().default(false),
  paymentTermsDays: z.number().int().min(0).max(365).optional().nullable(),
});
export type CustomerInput = z.infer<typeof customerSchema>;

export const productSchema = z.object({
  sku: optionalText(60),
  name: z.string().trim().min(1, 'Required').max(200),
  description: optionalText(1000),
  unitCode: z.string().trim().min(1).max(10).default('C62'),
  unitPrice: decimalString(),
  vatCategory: z.enum(EDITOR_VAT_CATEGORIES).default('S'),
  vatRate: decimalString().default('19'),
});
export type ProductInput = z.infer<typeof productSchema>;

export const invoiceLineSchema = z.object({
  productId: z.string().uuid().optional().nullable(),
  name: z.string().trim().min(1, 'Required').max(500),
  description: optionalText(2000),
  quantity: decimalString('Enter a quantity'),
  unitCode: z.string().trim().min(1).max(10).default('C62'),
  unitPrice: decimalString('Enter a price'),
  vatCategory: z.enum(EDITOR_VAT_CATEGORIES).default('S'),
  vatRate: decimalString().default('19'),
});
export type InvoiceLineInput = z.infer<typeof invoiceLineSchema>;

export const invoiceDraftSchema = z.object({
  customerId: z.string().uuid({ message: 'Choose a customer' }),
  issueDate: isoDate,
  dueDate: isoDate.optional().nullable(),
  deliveryDate: isoDate.optional().nullable(),
  servicePeriodStart: isoDate.optional().nullable(),
  servicePeriodEnd: isoDate.optional().nullable(),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .default('EUR'),
  buyerReference: optionalText(200),
  purchaseOrderReference: optionalText(200),
  note: optionalText(2000),
  paymentTerms: optionalText(1000),
  lines: z.array(invoiceLineSchema).max(500).default([]),
});
export type InvoiceDraftInput = z.infer<typeof invoiceDraftSchema>;

export const apiKeySchema = z.object({ name: z.string().trim().min(1).max(100) });

export const WEBHOOK_EVENTS = [
  'invoice.finalized',
  'document.processed',
  'validation.failed',
  'invoice.received',
] as const;

export const webhookSchema = z.object({
  url: z
    .string()
    .trim()
    .url()
    .refine((value) => /^https?:\/\//.test(value), 'Use an http(s) URL'),
  events: z.array(z.enum(WEBHOOK_EVENTS)).min(1, 'Choose at least one event'),
});

export const inviteMemberSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  role: z.enum(MEMBER_ROLES),
});
