import type {
  DocumentAllowanceCharge,
  InvoiceDraft,
  InvoiceLineDraft,
  VatCategoryCode,
} from '../model/invoice';
import { money } from '../money/money';

/** Fictional data only. Used by tests; not part of the published build. */

export interface LineOptions {
  quantity?: string;
  netPrice?: string;
  baseQuantity?: string;
  category?: VatCategoryCode;
  rate?: string | undefined;
  allowancesCents?: number[];
  chargesCents?: number[];
  currency?: string;
}

let lineCounter = 0;

export function line(options: LineOptions = {}): InvoiceLineDraft {
  lineCounter += 1;
  const currency = options.currency ?? 'EUR';
  const category = options.category ?? 'S';
  return {
    id: String(lineCounter),
    quantity: options.quantity ?? '1',
    unitCode: 'C62',
    allowances: (options.allowancesCents ?? []).map((cents) => ({
      amount: money(cents, currency),
      reason: 'Rabatt',
    })),
    charges: (options.chargesCents ?? []).map((cents) => ({
      amount: money(cents, currency),
      reason: 'Zuschlag',
    })),
    price: {
      netPrice: options.netPrice ?? '100.00',
      ...(options.baseQuantity !== undefined && { baseQuantity: options.baseQuantity }),
    },
    vat: {
      category,
      ...('rate' in options
        ? options.rate !== undefined && { rate: options.rate }
        : { rate: category === 'S' ? '19' : '0' }),
    },
    item: { name: 'Testartikel', classifications: [], attributes: [] },
  };
}

export function documentLevel(
  cents: number,
  category: VatCategoryCode = 'S',
  rate: string | undefined = '19',
  currency = 'EUR',
): DocumentAllowanceCharge {
  return {
    amount: money(cents, currency),
    vatCategory: category,
    ...(rate !== undefined && { vatRate: rate }),
    reason: 'Test',
  };
}

export function draft(overrides: Partial<InvoiceDraft> = {}): InvoiceDraft {
  return {
    number: 'RE-2026-00001',
    issueDate: '2025-04-01',
    typeCode: '380',
    currency: 'EUR',
    buyerReference: '04011000-12345-06',
    notes: [],
    process: { specificationIdentifier: 'test' },
    precedingInvoices: [],
    seller: {
      name: 'Muster Werkstatt GmbH',
      identifiers: [],
      vatId: 'DE123456789',
      address: {
        line1: 'Musterstraße 1',
        city: 'Musterstadt',
        postCode: '12345',
        countryCode: 'DE',
      },
    },
    buyer: {
      name: 'Beispiel Kunde AG',
      address: {
        line1: 'Beispielweg 2',
        city: 'Beispielstadt',
        postCode: '54321',
        countryCode: 'DE',
      },
    },
    allowances: [],
    charges: [],
    supportingDocuments: [],
    lines: [line()],
    ...overrides,
  };
}
