import { fixtures } from '../testing/fixtures';
import { isUblCreditNote, toUbl } from './write';

/**
 * Structure checks that run without the validator. Conformance itself is
 * proven by the KoSIT tests in kosit.kosit.spec.ts.
 */
const expectAll = (xml: string, fragments: string[]): void => {
  for (const fragment of fragments) {
    expect(xml).toContain(fragment);
  }
};

describe('toUbl', () => {
  const xml = toUbl(fixtures.comprehensive);

  it('writes an Invoice root with the UBL namespaces', () => {
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<Invoice ')).toBe(true);
    expectAll(xml, [
      'xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"',
      'xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"',
      'xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2"',
    ]);
  });

  it('writes the document level terms', () => {
    expectAll(xml, [
      '<cbc:CustomizationID>urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0</cbc:CustomizationID>',
      '<cbc:ProfileID>urn:fdc:peppol.eu:2017:poacc:billing:01:1.0</cbc:ProfileID>',
      '<cbc:ID>RE-2026-00042</cbc:ID>',
      '<cbc:IssueDate>2025-04-01</cbc:IssueDate>',
      '<cbc:DueDate>2025-04-15</cbc:DueDate>',
      '<cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode>',
      '<cbc:Note>#AAI#Vielen Dank für Ihren Auftrag.</cbc:Note>',
      '<cbc:Note>Zweiter Hinweis</cbc:Note>',
      '<cbc:TaxPointDate>2026-09-28</cbc:TaxPointDate>',
      '<cbc:DocumentCurrencyCode>EUR</cbc:DocumentCurrencyCode>',
      '<cbc:TaxCurrencyCode>CHF</cbc:TaxCurrencyCode>',
      '<cbc:AccountingCost>KST-100</cbc:AccountingCost>',
      '<cbc:BuyerReference>04011000-12345-06</cbc:BuyerReference>',
      '<cbc:SalesOrderID>AB-815</cbc:SalesOrderID>',
      '<cbc:ID schemeID="AVE">ZAEHLER-1</cbc:ID>',
      '<cbc:DocumentTypeCode>130</cbc:DocumentTypeCode>',
      '<cbc:EmbeddedDocumentBinaryObject mimeCode="text/csv" filename="anlage.csv">SGFsbG8gV2VsdA==</cbc:EmbeddedDocumentBinaryObject>',
      '<cbc:URI>https://muster-werkstatt.example/nachweise/42</cbc:URI>',
    ]);
    expect(xml).toMatch(/<cac:ProjectReference>\s*<cbc:ID>PRJ-7<\/cbc:ID>/);
    expect(xml).toMatch(/<cac:OrderReference>\s*<cbc:ID>B-4711<\/cbc:ID>/);
    expect(xml).toMatch(
      /<cac:InvoiceDocumentReference>\s*<cbc:ID>RE-2026-00010<\/cbc:ID>\s*<cbc:IssueDate>2026-08-01/,
    );
    expect(xml.match(/<cac:BillingReference>/g)).toHaveLength(2);
  });

  it('writes the parties', () => {
    expectAll(xml, [
      '<cbc:EndpointID schemeID="EM">rechnung@muster-werkstatt.example</cbc:EndpointID>',
      '<cbc:ID schemeID="0088">4000001123452</cbc:ID>',
      '<cbc:RegistrationName>Muster Werkstatt GmbH</cbc:RegistrationName>',
      '<cbc:CompanyID schemeID="0204">HRB 123456</cbc:CompanyID>',
      '<cbc:CompanyID>DE123456789</cbc:CompanyID>',
      '<cbc:CompanyID>12/345/67890</cbc:CompanyID>',
      '<cbc:ID>FC</cbc:ID>',
      '<cbc:CompanyLegalForm>Amtsgericht Musterstadt, Geschäftsführerin: Erika Mustermann</cbc:CompanyLegalForm>',
      '<cbc:AdditionalStreetName>Hof 2</cbc:AdditionalStreetName>',
      '<cbc:Line>Aufgang B</cbc:Line>',
      '<cbc:CountrySubentity>Berlin</cbc:CountrySubentity>',
      '<cbc:Telephone>+49 30 1234567</cbc:Telephone>',
      '<cbc:RegistrationName>Stadt Beispielstadt</cbc:RegistrationName>',
      '<cbc:Name>Beispielstadt Bauamt</cbc:Name>',
      '<cbc:CompanyID>DE987654321</cbc:CompanyID>',
      '<cbc:ElectronicMail>bauamt@beispielstadt.example</cbc:ElectronicMail>',
      '<cbc:Name>Muster Factoring GmbH</cbc:Name>',
      '<cbc:Name>Muster Steuerberatung</cbc:Name>',
      '<cbc:CompanyID>DE111222333</cbc:CompanyID>',
      '<cbc:Name>Bauhof Beispielstadt</cbc:Name>',
      '<cbc:ActualDeliveryDate>2026-09-28</cbc:ActualDeliveryDate>',
    ]);
  });

  it('writes one PaymentMeans per account and the payment means text only once', () => {
    expect(xml.match(/<cac:PaymentMeans>/g)).toHaveLength(2);
    expect(xml.match(/name="SEPA-Überweisung"/g)).toHaveLength(1);
    expectAll(xml, [
      '<cbc:PaymentMeansCode name="SEPA-Überweisung">58</cbc:PaymentMeansCode>',
      '<cbc:PaymentID>RE-2026-00042</cbc:PaymentID>',
      '<cbc:ID>DE75512108001245126199</cbc:ID>',
      '<cbc:ID>SOGEDEFFXXX</cbc:ID>',
      '<cbc:ID>DE12500105170648489890</cbc:ID>',
    ]);
  });

  it('writes amounts with two decimals and the currency', () => {
    // 10 x 70.00 - 5.00 + 2.50 = 697.50; -10.00 + 5.00 = 692.50; VAT 131.58; total 824.08
    expectAll(xml, [
      '<cbc:LineExtensionAmount currencyID="EUR">697.50</cbc:LineExtensionAmount>',
      '<cbc:TaxExclusiveAmount currencyID="EUR">692.50</cbc:TaxExclusiveAmount>',
      '<cbc:TaxInclusiveAmount currencyID="EUR">824.08</cbc:TaxInclusiveAmount>',
      '<cbc:AllowanceTotalAmount currencyID="EUR">10.00</cbc:AllowanceTotalAmount>',
      '<cbc:ChargeTotalAmount currencyID="EUR">5.00</cbc:ChargeTotalAmount>',
      '<cbc:PrepaidAmount currencyID="EUR">50.00</cbc:PrepaidAmount>',
      '<cbc:PayableAmount currencyID="EUR">774.08</cbc:PayableAmount>',
      '<cbc:TaxableAmount currencyID="EUR">692.50</cbc:TaxableAmount>',
      '<cbc:TaxAmount currencyID="EUR">131.58</cbc:TaxAmount>',
      '<cbc:TaxAmount currencyID="CHF">135.00</cbc:TaxAmount>',
    ]);
  });

  it('writes allowances, charges and line details', () => {
    expectAll(xml, [
      '<cbc:ChargeIndicator>true</cbc:ChargeIndicator>',
      '<cbc:ChargeIndicator>false</cbc:ChargeIndicator>',
      '<cbc:AllowanceChargeReasonCode>95</cbc:AllowanceChargeReasonCode>',
      '<cbc:AllowanceChargeReason>Treuerabatt</cbc:AllowanceChargeReason>',
      '<cbc:MultiplierFactorNumeric>10</cbc:MultiplierFactorNumeric>',
      '<cbc:BaseAmount currencyID="EUR">100.00</cbc:BaseAmount>',
      '<cbc:InvoicedQuantity unitCode="HUR">10</cbc:InvoicedQuantity>',
      '<cbc:Note>Leistungszeitraum September</cbc:Note>',
      '<cbc:AccountingCost>KST-101</cbc:AccountingCost>',
      '<cbc:LineID>10</cbc:LineID>',
      '<cbc:ID schemeID="AVE">OBJ-1</cbc:ID>',
      '<cbc:Description>Instandsetzung der Hebebühne</cbc:Description>',
      '<cbc:Name>Instandsetzung</cbc:Name>',
      '<cbc:ID schemeID="0160">4000001000012</cbc:ID>',
      '<cbc:ItemClassificationCode listID="STI" listVersionID="2008">72000000</cbc:ItemClassificationCode>',
      '<cbc:Name>Farbe</cbc:Name>',
      '<cbc:Value>blau</cbc:Value>',
      '<cbc:PriceAmount currencyID="EUR">70.00</cbc:PriceAmount>',
      '<cbc:BaseQuantity unitCode="HUR">1</cbc:BaseQuantity>',
      '<cbc:Amount currencyID="EUR">5.00</cbc:Amount>',
      '<cbc:BaseAmount currencyID="EUR">75.00</cbc:BaseAmount>',
    ]);
  });

  it('omits everything that is not set', () => {
    const minimal = toUbl(fixtures.standardRate);
    for (const absent of [
      'PayeeParty',
      'TaxRepresentativeParty',
      'AllowanceCharge',
      'TaxCurrencyCode',
      'OrderReference',
      'BillingReference',
      'AdditionalDocumentReference',
      'PrepaidAmount',
      'PayableRoundingAmount',
      'AllowanceTotalAmount',
      'InvoicePeriod',
      'BaseQuantity',
    ]) {
      expect(minimal).not.toContain(absent);
    }
    expect(minimal).not.toMatch(/<[^>]+\/>/); // no empty elements
  });

  it('writes exemption reasons for categories without VAT', () => {
    expectAll(toUbl(fixtures.reverseCharge), [
      '<cbc:ID>AE</cbc:ID>',
      '<cbc:Percent>0</cbc:Percent>',
      '<cbc:TaxExemptionReason>Steuerschuldnerschaft des Leistungsempfängers (Reverse charge)</cbc:TaxExemptionReason>',
      '<cbc:TaxAmount currencyID="EUR">0.00</cbc:TaxAmount>',
    ]);
  });

  it('writes direct debit and card details', () => {
    const debit = toUbl(fixtures.directDebit);
    expectAll(debit, [
      '<cbc:PaymentMeansCode>59</cbc:PaymentMeansCode>',
      '<cbc:ID schemeID="SEPA">DE98ZZZ09999999999</cbc:ID>',
    ]);
    expect(debit).toMatch(/<cac:PaymentMandate>\s*<cbc:ID>MANDAT-2026-1<\/cbc:ID>/);
    expect(debit).toMatch(/<cac:PayerFinancialAccount>\s*<cbc:ID>DE75512108001245126199/);

    const card = toUbl(fixtures.cardPayment);
    expectAll(card, [
      '<cbc:PrimaryAccountNumberID>1234561234</cbc:PrimaryAccountNumberID>',
      '<cbc:NetworkID>mapped-from-cii</cbc:NetworkID>',
      '<cbc:HolderName>Max Beispiel</cbc:HolderName>',
    ]);
    expect(
      toUbl({
        ...fixtures.cardPayment,
        payment: {
          meansCode: '48',
          creditTransfers: [],
          card: { primaryAccountNumber: '1234561234', networkId: 'VISA' },
        },
      }),
    ).toContain('<cbc:NetworkID>VISA</cbc:NetworkID>');
  });

  it('writes no PaymentMeans without payment instructions', () => {
    expect(toUbl({ ...fixtures.standardRate, payment: undefined })).not.toContain('PaymentMeans');
  });

  it('uses "NA" as order id when only the sales order reference is known', () => {
    const result = toUbl({ ...fixtures.standardRate, salesOrderReference: 'AB-1' });
    expect(result).toMatch(/<cac:OrderReference>\s*<cbc:ID>NA<\/cbc:ID>\s*<cbc:SalesOrderID>AB-1/);
  });

  it('writes the tax point date code into the invoice period (BT-8)', () => {
    const result = toUbl({ ...fixtures.standardRate, taxPointDateCode: '35' });
    expect(result).toMatch(/<cac:InvoicePeriod>\s*<cbc:DescriptionCode>35<\/cbc:DescriptionCode>/);
  });

  it('escapes special characters', () => {
    const result = toUbl({
      ...fixtures.standardRate,
      buyer: { ...fixtures.standardRate.buyer, name: 'Müller & Söhne <GmbH>' },
    });
    expect(result).toContain('Müller &amp; Söhne &lt;GmbH&gt;');
  });

  it('rejects values that are not decimal numbers', () => {
    const invoice = fixtures.standardRate;
    const [first] = invoice.lines;
    if (!first) throw new Error('fixture has no line');
    expect(() => toUbl({ ...invoice, lines: [{ ...first, quantity: 'acht' }] })).toThrow(
      /Not a decimal/,
    );
  });

  describe('credit note (type code 381)', () => {
    const creditNote = toUbl({
      ...fixtures.creditNote,
      projectReference: 'PRJ-7',
      tenderOrLotReference: 'LOS-2',
      taxPointDate: '2026-09-28',
    });

    it('recognises credit note type codes', () => {
      expect(isUblCreditNote('381')).toBe(true);
      expect(isUblCreditNote('380')).toBe(false);
    });

    it('uses the CreditNote root and element names', () => {
      expectAll(creditNote, [
        '<CreditNote xmlns="urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2"',
        '<cbc:CreditNoteTypeCode>381</cbc:CreditNoteTypeCode>',
        '<cac:CreditNoteLine>',
        '<cbc:CreditedQuantity unitCode="HUR">8</cbc:CreditedQuantity>',
      ]);
      expect(creditNote).not.toContain('InvoiceLine');
      expect(creditNote).not.toContain('InvoicedQuantity');
    });

    it('references the original invoice (BT-25)', () => {
      expect(creditNote).toMatch(
        /<cac:InvoiceDocumentReference>\s*<cbc:ID>RE-2026-00042<\/cbc:ID>/,
      );
    });

    it('moves the due date into PaymentMeans and the project into a document reference', () => {
      expect(creditNote).not.toContain('<cbc:DueDate>');
      expect(creditNote).toContain('<cbc:PaymentDueDate>2025-04-15</cbc:PaymentDueDate>');
      expect(creditNote).not.toContain('ProjectReference');
      expect(creditNote).toMatch(
        /<cbc:ID>PRJ-7<\/cbc:ID>\s*<cbc:DocumentTypeCode>50<\/cbc:DocumentTypeCode>/,
      );
      expect(creditNote).toContain('<cac:OriginatorDocumentReference>');
      expect(creditNote.indexOf('<cbc:TaxPointDate>')).toBeLessThan(
        creditNote.indexOf('<cbc:CreditNoteTypeCode>'),
      );
    });
  });
});
