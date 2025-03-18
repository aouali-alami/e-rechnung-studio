import { fromCii } from './cii/read';
import { toCii } from './cii/write';
import { detectFormat } from './detect/detect';
import type { Invoice } from './model/invoice';
import { InvoiceReadError } from './model/read-helpers';
import { type FixtureName, fixtures } from './testing/fixtures';
import { fromUbl } from './ubl/read';
import { toUbl } from './ubl/write';
import { XmlReadError } from './xml/read';

/**
 * Model-level round trip without the validator: writing an invoice and reading
 * it back must give the identical canonical invoice, for every field of the model.
 */
const names = Object.keys(fixtures) as FixtureName[];
const plain = (invoice: Invoice): Invoice => JSON.parse(JSON.stringify(invoice)) as Invoice;

describe.each(names)('fixture %s', (name) => {
  const invoice = plain(fixtures[name]);

  it('survives UBL unchanged', () => {
    expect(fromUbl(toUbl(invoice))).toEqual(invoice);
  });

  it('survives CII unchanged', () => {
    // The CII schema carries only one preceding invoice reference (BG-3).
    const expected = { ...invoice, precedingInvoices: invoice.precedingInvoices.slice(0, 1) };
    expect(fromCii(toCii(invoice))).toEqual(expected);
  });

  it('is detected by content', () => {
    expect(detectFormat(toUbl(invoice))).toBe(
      invoice.typeCode === '381' ? 'UBL_CREDIT_NOTE' : 'UBL_INVOICE',
    );
    expect(detectFormat(toCii(invoice))).toBe('CII');
  });
});

describe('reading', () => {
  const ubl = toUbl(fixtures.comprehensive);
  const cii = toCii(fixtures.comprehensive);

  it('accepts bytes as well as text', () => {
    const bytes = new TextEncoder().encode(ubl);
    expect(fromUbl(bytes)).toEqual(fromUbl(ubl));
    expect(fromCii(new TextEncoder().encode(cii))).toEqual(fromCii(cii));
  });

  it('accepts a byte order mark and other namespace prefixes', () => {
    const renamed = `\uFEFF${cii}`
      .replace(/rsm:/g, 'a:')
      .replace(/xmlns:rsm/g, 'xmlns:a')
      .replace(/ram:/g, 'b:')
      .replace(/xmlns:ram/g, 'xmlns:b');
    expect(fromCii(renamed)).toEqual(fromCii(cii));

    const prefixed = ubl
      .replace('<Invoice xmlns=', '<inv:Invoice xmlns:inv=')
      .replace('</Invoice>', '</inv:Invoice>');
    expect(fromUbl(prefixed)).toEqual(fromUbl(ubl));
  });

  it('honours the declared encoding', () => {
    const latin1 = ubl.replace('encoding="UTF-8"', 'encoding="ISO-8859-1"');
    const bytes = Uint8Array.from([...latin1].map((character) => character.charCodeAt(0)));
    expect(fromUbl(bytes).seller.address.line1).toBe('Musterstraße 1');
  });

  it('keeps the line breaks of structured payment terms (BR-DE-18)', () => {
    const terms = '#SKONTO#TAGE=7#PROZENT=2.00#\n#SKONTO#TAGE=14#PROZENT=1.00#\n';
    const invoice = { ...fixtures.standardRate, paymentTerms: terms };
    expect(fromUbl(toUbl(invoice)).paymentTerms).toBe(terms);
    expect(fromCii(toCii(invoice)).paymentTerms).toBe(terms);
  });

  it('reads documents in the wrong syntax as an error', () => {
    expect(() => fromUbl(cii)).toThrow(InvoiceReadError);
    expect(() => fromCii(ubl)).toThrow(InvoiceReadError);
    expect(() => fromUbl('just text')).toThrow(InvoiceReadError);
  });

  it('refuses documents with a DOCTYPE', () => {
    const attack = ubl.replace(
      '<Invoice ',
      '<!DOCTYPE Invoice [<!ENTITY x SYSTEM "file:///etc/passwd">]>\n<Invoice ',
    );
    expect(() => fromUbl(attack)).toThrow(XmlReadError);
  });

  it('reports malformed XML', () => {
    expect(() => fromUbl(ubl.replace('</cbc:ID>', '</cbc:Wrong>'))).toThrow(XmlReadError);
  });

  it('reports amounts with more than two decimals instead of rounding them', () => {
    const broken = ubl.replace(
      '<cbc:PayableAmount currencyID="EUR">774.08</cbc:PayableAmount>',
      '<cbc:PayableAmount currencyID="EUR">774.085</cbc:PayableAmount>',
    );
    expect(() => fromUbl(broken)).toThrow(/more than 2 decimals/);
  });

  it('reports a missing currency', () => {
    const broken = cii.replace('<ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>', '');
    expect(() => fromCii(broken)).toThrow(InvoiceReadError);
  });

  it('tolerates documents with almost nothing in them', () => {
    const emptyUbl =
      '<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" ' +
      'xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">' +
      '<cbc:ID>1</cbc:ID><cbc:DocumentCurrencyCode>EUR</cbc:DocumentCurrencyCode></Invoice>';
    const invoice = fromUbl(emptyUbl);
    expect(invoice.number).toBe('1');
    expect(invoice.lines).toEqual([]);
    expect(invoice.seller).toEqual({ name: '', identifiers: [], address: { countryCode: '' } });
    expect(invoice.totals.amountDue).toEqual({ amount: 0, currency: 'EUR' });

    const emptyCii =
      '<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" ' +
      'xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100">' +
      '<rsm:SupplyChainTradeTransaction><ram:ApplicableHeaderTradeSettlement>' +
      '<ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>' +
      '</ram:ApplicableHeaderTradeSettlement></rsm:SupplyChainTradeTransaction></rsm:CrossIndustryInvoice>';
    expect(fromCii(emptyCii).lines).toEqual([]);
    expect(fromCii(emptyCii).payment).toBeUndefined();
  });

  it('reads variants that other software writes', () => {
    // Department instead of person, proprietary account id, "1" as boolean, unknown date format.
    const variant = toCii({
      ...fixtures.allowancesAndCharges,
      taxPointDateCode: '35',
      payment: { meansCode: '30', creditTransfers: [{ accountId: 'KONTO-1' }] },
    })
      .replace(
        /<ram:PersonName>([^<]*)<\/ram:PersonName>/,
        '<ram:DepartmentName>$1</ram:DepartmentName>',
      )
      .replace(/<udt:Indicator>true<\/udt:Indicator>/g, '<udt:Indicator>1</udt:Indicator>')
      .replace(
        '<udt:DateTimeString format="102">20261015</udt:DateTimeString>',
        '<udt:DateTimeString format="203">202610151200</udt:DateTimeString>',
      );
    const invoice = fromCii(variant);
    expect(invoice.seller.contact?.name).toBe('Erika Mustermann');
    expect(invoice.payment?.creditTransfers[0]?.accountId).toBe('KONTO-1');
    expect(invoice.charges).toHaveLength(1);
    expect(invoice.lines[0]?.charges).toHaveLength(1);
    expect(invoice.dueDate).toBe('202610151200');
    expect(invoice.taxPointDateCode).toBe('35');
  });

  it('reads a UBL tax registration with any non-VAT scheme as BT-32', () => {
    const variant = toUbl(fixtures.smallBusiness).replace(
      '<cbc:ID>FC</cbc:ID>',
      '<cbc:ID>???</cbc:ID>',
    );
    expect(fromUbl(variant).seller.taxRegistrationId).toBe('12/345/67890');
    expect(fromUbl(variant).seller.vatId).toBeUndefined();
  });

  it('keeps a real order id next to the sales order id', () => {
    const invoice = { ...fixtures.standardRate, salesOrderReference: 'AB-1' };
    expect(fromUbl(toUbl(invoice)).purchaseOrderReference).toBeUndefined();
    expect(
      fromUbl(toUbl({ ...invoice, purchaseOrderReference: 'B-1' })).purchaseOrderReference,
    ).toBe('B-1');
  });
});

describe('detectFormat', () => {
  it('recognises PDF files by their marker', () => {
    expect(detectFormat(new TextEncoder().encode('%PDF-1.7\n…'))).toBe('PDF');
    expect(detectFormat('%PDF-1.4')).toBe('PDF');
    expect(detectFormat(new TextEncoder().encode('\n\n%PDF-1.7'))).toBe('PDF');
  });

  it('returns UNKNOWN for anything else', () => {
    expect(detectFormat('')).toBe('UNKNOWN');
    expect(detectFormat('hello')).toBe('UNKNOWN');
    expect(detectFormat('<html xmlns="http://www.w3.org/1999/xhtml"></html>')).toBe('UNKNOWN');
    expect(detectFormat('<Invoice xmlns="urn:something:else"/>')).toBe('UNKNOWN');
    expect(detectFormat('<Invoice/>')).toBe('UNKNOWN');
    expect(detectFormat(new Uint8Array([0, 1, 2, 3]))).toBe('UNKNOWN');
    expect(detectFormat(new Uint8Array())).toBe('UNKNOWN');
  });

  it('skips the XML declaration and comments before the root element', () => {
    const xml =
      '<?xml version="1.0"?>\n<!-- generated -->\n' +
      "<x:CreditNote xmlns:x='urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2'/>";
    expect(detectFormat(xml)).toBe('UBL_CREDIT_NOTE');
  });
});
