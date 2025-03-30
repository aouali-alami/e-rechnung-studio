import {
  Decimal,
  type InvoiceDraft,
  type InvoiceLineDraft,
  PEPPOL_BILLING_PROCESS_ID,
  type VatCategoryCode,
  XRECHNUNG_SPECIFICATION_ID,
} from '@erechnung/einvoice';
import { DEFAULT_EXEMPTION_TEXTS } from '@erechnung/shared';
import type {
  Customer,
  Invoice as InvoiceRow,
  InvoiceLine as LineRow,
  Organization,
  Prisma,
} from '@prisma/client';
import { isoDate, toIsoDate } from '../common/dates';

/** UNTDID 1001 codes used by the app. */
export const TYPE_CODES = { INVOICE: '380', CREDIT_NOTE: '381' } as const;

const ZERO_RATE_CATEGORIES = new Set(['AE', 'K', 'E', 'Z', 'G']);

/** Prisma Decimal to a plain decimal string (never scientific notation). */
export function decimalText(value: Prisma.Decimal | string | number): string {
  const text = typeof value === 'object' ? value.toFixed() : String(value);
  return Decimal.parse(text).normalize().toString();
}

export interface MapperInput {
  organization: Organization;
  customer: Customer;
  invoice: InvoiceRow;
  lines: LineRow[];
  original?: { number: string | null; issueDate: Date } | null;
}

const blank = (value: string | null | undefined): value is null | undefined =>
  value === null || value === undefined || value.trim() === '';
const text = (value: string | null | undefined): string | undefined =>
  blank(value) ? undefined : value.trim();

/**
 * Builds the canonical EN 16931 invoice draft from the stored invoice, the seller
 * (organization) and the buyer (customer). Totals are calculated afterwards by
 * `calculateInvoice`, so they always follow the BR-CO rules.
 */
export function toCanonicalDraft({
  organization: org,
  customer,
  invoice,
  lines,
  original,
}: MapperInput): InvoiceDraft {
  const buyerAddress = {
    line1: text(customer.street),
    line2: text(customer.addressLine2),
    city: text(customer.city),
    postCode: text(customer.postCode),
    countryCode: customer.countryCode,
  };
  const categories = new Set(lines.map((line) => line.vatCategory));

  const canonicalLines = lines
    .slice()
    .sort((a, b) => a.position - b.position)
    .map((line, index): InvoiceLineDraft => ({
      id: String(index + 1),
      quantity: decimalText(line.quantity),
      unitCode: line.unitCode,
      allowances: [],
      charges: [],
      price: { netPrice: decimalText(line.unitPrice) },
      vat: {
        category: line.vatCategory as VatCategoryCode,
        ...(line.vatCategory !== 'O' && {
          rate: ZERO_RATE_CATEGORIES.has(line.vatCategory) ? '0' : decimalText(line.vatRate),
        }),
      },
      item: {
        name: line.name,
        ...(text(line.description) && { description: text(line.description) }),
        classifications: [],
        attributes: [],
      },
    }));

  const exemptions: InvoiceDraft['vatExemptions'] = {};
  if (categories.has('AE')) {
    exemptions.AE = {
      reason: text(org.reverseChargeText) ?? DEFAULT_EXEMPTION_TEXTS.reverseCharge.de,
      reasonCode: 'VATEX-EU-AE',
    };
  }
  if (categories.has('K')) {
    exemptions.K = {
      reason: text(org.intraCommunityText) ?? DEFAULT_EXEMPTION_TEXTS.intraCommunity.de,
      reasonCode: 'VATEX-EU-IC',
    };
  }
  if (categories.has('E')) {
    exemptions.E = {
      reason: org.smallBusiness
        ? (text(org.smallBusinessText) ?? DEFAULT_EXEMPTION_TEXTS.smallBusiness.de)
        : DEFAULT_EXEMPTION_TEXTS.exempt.de,
    };
  }

  const servicePeriod =
    invoice.servicePeriodStart || invoice.servicePeriodEnd
      ? {
          startDate: toIsoDate(invoice.servicePeriodStart),
          endDate: toIsoDate(invoice.servicePeriodEnd),
        }
      : undefined;
  const deliveryDate = toIsoDate(invoice.deliveryDate);
  // An intra-community supply needs the country of the delivery address (BR-IC-12).
  const delivery =
    deliveryDate || categories.has('K')
      ? {
          ...(deliveryDate && { actualDeliveryDate: deliveryDate }),
          ...(categories.has('K') && { address: buyerAddress }),
        }
      : undefined;

  const customerAddress = text(customer.electronicAddress);
  const customerEmail = text(customer.email);
  const electronicAddress = customerAddress
    ? { value: customerAddress, schemeId: text(customer.electronicAddressScheme) ?? 'EM' }
    : customerEmail
      ? { value: customerEmail, schemeId: 'EM' }
      : undefined;
  const note = text(invoice.note);
  const registrationId = text(org.registrationId);
  const sellerEmail = text(org.email);
  const iban = text(org.iban);

  return {
    number: invoice.number ?? 'ENTWURF',
    issueDate: isoDate(invoice.issueDate),
    typeCode: TYPE_CODES[invoice.type],
    currency: invoice.currency,
    ...(toIsoDate(invoice.dueDate) && { dueDate: toIsoDate(invoice.dueDate) }),
    ...(text(invoice.buyerReference ?? customer.buyerReference) && {
      buyerReference: text(invoice.buyerReference ?? customer.buyerReference),
    }),
    ...(text(invoice.purchaseOrderReference) && {
      purchaseOrderReference: text(invoice.purchaseOrderReference),
    }),
    ...(text(invoice.paymentTerms) && { paymentTerms: text(invoice.paymentTerms) }),
    notes: note ? [{ text: note }] : [],
    process: {
      businessProcessType: PEPPOL_BILLING_PROCESS_ID,
      specificationIdentifier: XRECHNUNG_SPECIFICATION_ID,
    },
    precedingInvoices: original?.number
      ? [{ number: original.number, issueDate: toIsoDate(original.issueDate) }]
      : [],
    seller: {
      name: org.name,
      identifiers: [],
      ...(registrationId && { legalRegistrationId: { value: registrationId } }),
      ...(text(org.vatId) && { vatId: text(org.vatId) }),
      ...(text(org.taxNumber) && { taxRegistrationId: text(org.taxNumber) }),
      ...(text(org.legalInfo) && { additionalLegalInfo: text(org.legalInfo) }),
      ...(sellerEmail && { electronicAddress: { value: sellerEmail, schemeId: 'EM' } }),
      address: {
        line1: text(org.street),
        line2: text(org.addressLine2),
        city: text(org.city),
        postCode: text(org.postCode),
        countryCode: org.countryCode,
      },
      contact: { name: text(org.contactName), phone: text(org.phone), email: text(org.email) },
    },
    buyer: {
      name: customer.name,
      ...(text(customer.vatId) && { vatId: text(customer.vatId) }),
      ...(electronicAddress && { electronicAddress }),
      address: buyerAddress,
      ...((text(customer.contactName) || text(customer.phone) || text(customer.email)) && {
        contact: {
          name: text(customer.contactName),
          phone: text(customer.phone),
          email: text(customer.email),
        },
      }),
    },
    ...(delivery && { delivery }),
    ...(servicePeriod && { invoicingPeriod: servicePeriod }),
    ...(iban && {
      payment: {
        meansCode: '58',
        ...(invoice.number && { remittanceInformation: invoice.number }),
        creditTransfers: [
          {
            accountId: iban.replace(/\s+/g, ''),
            accountName: org.name,
            ...(text(org.bic) && { serviceProviderId: text(org.bic) }),
          },
        ],
      },
    }),
    allowances: [],
    charges: [],
    supportingDocuments: [],
    lines: canonicalLines,
    vatExemptions: exemptions,
  };
}
