import { formatInvoiceNumber, numberingPeriod } from './numbering';
import {
  customerSchema,
  invoiceDraftSchema,
  numberFormat,
  organizationSettingsSchema,
  vatId,
} from './schemas';

describe('formatInvoiceNumber', () => {
  it.each([
    ['RE-{YYYY}-{SEQ:5}', 'RE-2026-00042'],
    ['{YY}{MM}-{SEQ}', '2610-42'],
    ['GS/{YYYY}/{SEQ:3}', 'GS/2026/042'],
    ['{SEQ:2}', '42'],
  ])('formats %s', (pattern, expected) => {
    expect(formatInvoiceNumber(pattern, { year: 2026, month: 10 }, 42)).toBe(expected);
  });

  it('does not truncate sequences longer than the padding', () => {
    expect(formatInvoiceNumber('{SEQ:2}', { year: 2026, month: 1 }, 1234)).toBe('1234');
  });

  it('rejects invalid sequence numbers', () => {
    expect(() => formatInvoiceNumber('{SEQ}', { year: 2026, month: 1 }, 0)).toThrow();
    expect(() => formatInvoiceNumber('{SEQ}', { year: 2026, month: 1 }, 1.5)).toThrow();
  });

  it('uses the year as period only when numbers restart yearly', () => {
    expect(numberingPeriod(true, 2026)).toBe(2026);
    expect(numberingPeriod(false, 2026)).toBe(0);
  });
});

describe('schemas', () => {
  it('validates number formats', () => {
    expect(numberFormat.safeParse('RE-{YYYY}-{SEQ:5}').success).toBe(true);
    expect(numberFormat.safeParse('RE-{YYYY}').success).toBe(false);
    expect(numberFormat.safeParse('RE-{DD}-{SEQ}').success).toBe(false);
  });

  it('normalises VAT IDs', () => {
    expect(vatId.parse(' de 123 456 789 ')).toBe('DE123456789');
    expect(vatId.safeParse('123456789').success).toBe(false);
  });

  it('turns empty optional fields into null', () => {
    const customer = customerSchema.parse({
      name: 'Kunde',
      email: '',
      vatId: '',
      buyerReference: '',
    });
    expect(customer).toMatchObject({
      email: null,
      vatId: null,
      buyerReference: null,
      countryCode: 'DE',
    });
  });

  it('validates the IBAN format in the organization settings', () => {
    expect(
      organizationSettingsSchema.parse({ name: 'X', iban: 'de75 5121 0800 1245 1261 99' }).iban,
    ).toBe('DE75512108001245126199');
    expect(organizationSettingsSchema.safeParse({ name: 'X', iban: 'nope' }).success).toBe(false);
  });

  it('requires decimal strings for quantities and prices', () => {
    const base = { customerId: '6f0a3c7e-1d3b-4b8e-9a0c-1f2e3d4c5b6a', issueDate: '2025-04-01' };
    expect(
      invoiceDraftSchema.safeParse({
        ...base,
        lines: [{ name: 'x', quantity: '1.5', unitPrice: '9.99' }],
      }).success,
    ).toBe(true);
    expect(
      invoiceDraftSchema.safeParse({
        ...base,
        lines: [{ name: 'x', quantity: '1,5', unitPrice: '9.99' }],
      }).success,
    ).toBe(false);
  });
});
