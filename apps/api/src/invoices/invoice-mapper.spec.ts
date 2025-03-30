import { calculateInvoice, prevalidate, toCii, toUbl } from '@erechnung/einvoice';
import { toCanonicalDraft } from './invoice-mapper';
import { invoiceRow, taxCases } from './tax-cases.testing';

describe('toCanonicalDraft', () => {
  it.each(Object.entries(taxCases))(
    'maps the %s case without pre-validation issues',
    (_name, input) => {
      const invoice = calculateInvoice(toCanonicalDraft(input));
      expect(prevalidate(invoice)).toEqual([]);
      expect(() => toUbl(invoice)).not.toThrow();
      expect(() => toCii(invoice)).not.toThrow();
    },
  );

  it('takes the buyer reference from the customer unless the invoice overrides it', () => {
    expect(toCanonicalDraft(taxCases.standard).buyerReference).toBe('04011000-12345-06');
    expect(
      toCanonicalDraft({ ...taxCases.standard, invoice: invoiceRow({ buyerReference: 'ABC' }) })
        .buyerReference,
    ).toBe('ABC');
  });

  it('writes exemption reasons and zero rates for AE, K and E', () => {
    expect(
      calculateInvoice(toCanonicalDraft(taxCases.reverseCharge)).vatBreakdown[0],
    ).toMatchObject({
      category: 'AE',
      rate: '0',
      exemptionReason: 'Steuerschuldnerschaft des Leistungsempfängers',
      exemptionReasonCode: 'VATEX-EU-AE',
    });
    expect(
      calculateInvoice(toCanonicalDraft(taxCases.smallBusiness)).vatBreakdown[0]?.exemptionReason,
    ).toBe('Kein Ausweis der Umsatzsteuer gemäß § 19 UStG');
    const intra = toCanonicalDraft(taxCases.intraCommunity);
    expect(intra.delivery?.address?.countryCode).toBe('NL');
  });

  it('references the original invoice and uses type code 381 for credit notes', () => {
    const draft = toCanonicalDraft(taxCases.creditNote);
    expect(draft.typeCode).toBe('381');
    expect(draft.precedingInvoices).toEqual([{ number: 'RE-2026-00042', issueDate: '2025-04-01' }]);
  });

  it('removes spaces from the IBAN and keeps decimals exact', () => {
    const draft = toCanonicalDraft(taxCases.mixed);
    expect(draft.payment?.creditTransfers[0]?.accountId).toBe('DE75512108001245126199');
    expect(draft.lines[2]?.price.netPrice).toBe('1.115');
  });
});
