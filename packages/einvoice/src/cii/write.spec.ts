import { fixtures } from '../testing/fixtures';
import { TAX_POINT_CODE_TO_CII, toCii } from './write';

/**
 * Structure checks that run without the validator. Conformance itself is
 * proven by the KoSIT tests in kosit.kosit.spec.ts.
 */
const expectAll = (xml: string, fragments: string[]): void => {
  for (const fragment of fragments) {
    expect(xml).toContain(fragment);
  }
};

describe('toCii', () => {
  const xml = toCii(fixtures.comprehensive);

  it('writes a CrossIndustryInvoice root with the CII namespaces', () => {
    expect(
      xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<rsm:CrossIndustryInvoice '),
    ).toBe(true);
    expectAll(xml, [
      'xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100"',
      'xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100"',
      'xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100"',
      'xmlns:qdt="urn:un:unece:uncefact:data:standard:QualifiedDataType:100"',
    ]);
  });

  it('writes the document level terms', () => {
    expectAll(xml, [
      '<ram:ID>urn:fdc:peppol.eu:2017:poacc:billing:01:1.0</ram:ID>',
      '<ram:ID>urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0</ram:ID>',
      '<ram:ID>RE-2026-00042</ram:ID>',
      '<ram:TypeCode>380</ram:TypeCode>',
      '<udt:DateTimeString format="102">20261001</udt:DateTimeString>',
      '<ram:Content>Vielen Dank für Ihren Auftrag.</ram:Content>',
      '<ram:SubjectCode>AAI</ram:SubjectCode>',
      '<ram:BuyerReference>04011000-12345-06</ram:BuyerReference>',
      '<ram:TaxCurrencyCode>CHF</ram:TaxCurrencyCode>',
      '<ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>',
      '<udt:DateString format="102">20260928</udt:DateString>',
      '<ram:ReferenceTypeCode>AVE</ram:ReferenceTypeCode>',
      '<ram:TypeCode>916</ram:TypeCode>',
      '<ram:TypeCode>50</ram:TypeCode>',
      '<ram:TypeCode>130</ram:TypeCode>',
      '<ram:AttachmentBinaryObject mimeCode="text/csv" filename="anlage.csv">SGFsbG8gV2VsdA==</ram:AttachmentBinaryObject>',
      '<ram:URIID>https://muster-werkstatt.example/nachweise/42</ram:URIID>',
      '<ram:Description>Zahlbar innerhalb von 14 Tagen ohne Abzug.</ram:Description>',
      '<udt:DateTimeString format="102">20261015</udt:DateTimeString>',
    ]);
    expect(xml).toMatch(/<ram:SpecifiedProcuringProject>\s*<ram:ID>PRJ-7<\/ram:ID>/);
    expect(xml).toMatch(/<ram:SellerOrderReferencedDocument>\s*<ram:IssuerAssignedID>AB-815</);
    expect(xml).toMatch(/<ram:BuyerOrderReferencedDocument>\s*<ram:IssuerAssignedID>B-4711</);
    expect(xml).toMatch(/<ram:ContractReferencedDocument>\s*<ram:IssuerAssignedID>V-2026-11</);
    expect(xml).toMatch(/<ram:DespatchAdviceReferencedDocument>\s*<ram:IssuerAssignedID>LS-99</);
    expect(xml).toMatch(/<ram:ReceivingAdviceReferencedDocument>\s*<ram:IssuerAssignedID>WE-33</);
    expect(xml).toMatch(/<ram:ReceivableSpecifiedTradeAccountingAccount>\s*<ram:ID>KST-100</);
  });

  it('writes only the first preceding invoice, as the schema allows one', () => {
    expect(xml.match(/<ram:InvoiceReferencedDocument>/g)).toHaveLength(1);
    expect(xml).toMatch(
      /<ram:IssuerAssignedID>RE-2026-00010<\/ram:IssuerAssignedID>\s*<ram:FormattedIssueDateTime>\s*<qdt:DateTimeString format="102">20260801</,
    );
  });

  it('writes the parties', () => {
    expectAll(xml, [
      '<ram:ID>LIEF-55</ram:ID>',
      '<ram:GlobalID schemeID="0088">4000001123452</ram:GlobalID>',
      '<ram:Name>Muster Werkstatt GmbH</ram:Name>',
      '<ram:Description>Amtsgericht Musterstadt, Geschäftsführerin: Erika Mustermann</ram:Description>',
      '<ram:ID schemeID="0204">HRB 123456</ram:ID>',
      '<ram:TradingBusinessName>Muster Werkstatt</ram:TradingBusinessName>',
      '<ram:PersonName>Erika Mustermann</ram:PersonName>',
      '<ram:CompleteNumber>+49 30 1234567</ram:CompleteNumber>',
      '<ram:LineTwo>Hof 2</ram:LineTwo>',
      '<ram:LineThree>Aufgang B</ram:LineThree>',
      '<ram:CountrySubDivisionName>Berlin</ram:CountrySubDivisionName>',
      '<ram:URIID schemeID="EM">rechnung@muster-werkstatt.example</ram:URIID>',
      '<ram:ID schemeID="VA">DE123456789</ram:ID>',
      '<ram:ID schemeID="FC">12/345/67890</ram:ID>',
      '<ram:ID>KD-1001</ram:ID>',
      '<ram:Name>Stadt Beispielstadt</ram:Name>',
      '<ram:ID schemeID="VA">DE987654321</ram:ID>',
      '<ram:Name>Muster Factoring GmbH</ram:Name>',
      '<ram:ID>FACT-9</ram:ID>',
      '<ram:Name>Muster Steuerberatung</ram:Name>',
      '<ram:ID schemeID="VA">DE111222333</ram:ID>',
      '<ram:Name>Bauhof Beispielstadt</ram:Name>',
      '<ram:GlobalID schemeID="0088">4000001987658</ram:GlobalID>',
    ]);
  });

  it('writes payment means with IBAN and BIC', () => {
    expect(xml.match(/<ram:SpecifiedTradeSettlementPaymentMeans>/g)).toHaveLength(2);
    expectAll(xml, [
      '<ram:TypeCode>58</ram:TypeCode>',
      '<ram:Information>SEPA-Überweisung</ram:Information>',
      '<ram:PaymentReference>RE-2026-00042</ram:PaymentReference>',
      '<ram:IBANID>DE75512108001245126199</ram:IBANID>',
      '<ram:AccountName>Muster Werkstatt GmbH</ram:AccountName>',
      '<ram:BICID>SOGEDEFFXXX</ram:BICID>',
    ]);
  });

  it('writes a non-IBAN account as proprietary id', () => {
    const invoice = fixtures.standardRate;
    const result = toCii({
      ...invoice,
      payment: { meansCode: '30', creditTransfers: [{ accountId: '1234567890' }] },
    });
    expect(result).toContain('<ram:ProprietaryID>1234567890</ram:ProprietaryID>');
    expect(result).not.toContain('IBANID');
  });

  it('writes amounts with two decimals and the VAT totals with currency', () => {
    expectAll(xml, [
      '<ram:LineTotalAmount>697.50</ram:LineTotalAmount>',
      '<ram:ChargeTotalAmount>5.00</ram:ChargeTotalAmount>',
      '<ram:AllowanceTotalAmount>10.00</ram:AllowanceTotalAmount>',
      '<ram:TaxBasisTotalAmount>692.50</ram:TaxBasisTotalAmount>',
      '<ram:TaxTotalAmount currencyID="EUR">131.58</ram:TaxTotalAmount>',
      '<ram:TaxTotalAmount currencyID="CHF">135.00</ram:TaxTotalAmount>',
      '<ram:GrandTotalAmount>824.08</ram:GrandTotalAmount>',
      '<ram:TotalPrepaidAmount>50.00</ram:TotalPrepaidAmount>',
      '<ram:DuePayableAmount>774.08</ram:DuePayableAmount>',
      '<ram:CalculatedAmount>131.58</ram:CalculatedAmount>',
      '<ram:BasisAmount>692.50</ram:BasisAmount>',
      '<ram:RateApplicablePercent>19</ram:RateApplicablePercent>',
    ]);
  });

  it('writes allowances, charges and line details', () => {
    expectAll(xml, [
      '<udt:Indicator>true</udt:Indicator>',
      '<udt:Indicator>false</udt:Indicator>',
      '<ram:CalculationPercent>10</ram:CalculationPercent>',
      '<ram:ReasonCode>95</ram:ReasonCode>',
      '<ram:Reason>Treuerabatt</ram:Reason>',
      '<ram:LineID>1</ram:LineID>',
      '<ram:Content>Leistungszeitraum September</ram:Content>',
      '<ram:GlobalID schemeID="0160">4000001000012</ram:GlobalID>',
      '<ram:SellerAssignedID>ART-1</ram:SellerAssignedID>',
      '<ram:BuyerAssignedID>MAT-9</ram:BuyerAssignedID>',
      '<ram:Name>Instandsetzung</ram:Name>',
      '<ram:Description>Instandsetzung der Hebebühne</ram:Description>',
      '<ram:Description>Farbe</ram:Description>',
      '<ram:Value>blau</ram:Value>',
      '<ram:ClassCode listID="STI" listVersionID="2008">72000000</ram:ClassCode>',
      '<ram:LineID>10</ram:LineID>',
      '<ram:ChargeAmount>75.00</ram:ChargeAmount>',
      '<ram:ActualAmount>5.00</ram:ActualAmount>',
      '<ram:ChargeAmount>70.00</ram:ChargeAmount>',
      '<ram:BasisQuantity unitCode="HUR">1</ram:BasisQuantity>',
      '<ram:BilledQuantity unitCode="HUR">10</ram:BilledQuantity>',
      '<ram:ID>KST-101</ram:ID>',
    ]);
    expect(xml).toMatch(/<ram:OriginTradeCountry>\s*<ram:ID>DE<\/ram:ID>/);
  });

  it('keeps the mandatory but empty delivery element and omits the rest', () => {
    const minimal = toCii({ ...fixtures.standardRate, delivery: undefined });
    expect(minimal).toContain('<ram:ApplicableHeaderTradeDelivery/>');
    for (const absent of [
      'PayeeTradeParty',
      'SellerTaxRepresentativeTradeParty',
      'SpecifiedTradeAllowanceCharge',
      'TaxCurrencyCode',
      'InvoiceReferencedDocument',
      'AdditionalReferencedDocument',
      'TotalPrepaidAmount',
      'RoundingAmount',
      'GrossPriceProductTradePrice',
      'BillingSpecifiedPeriod',
    ]) {
      expect(minimal).not.toContain(absent);
    }
  });

  it('writes a gross price without a discount', () => {
    const invoice = fixtures.standardRate;
    const [first] = invoice.lines;
    if (!first) throw new Error('fixture has no line');
    const result = toCii({
      ...invoice,
      lines: [{ ...first, price: { ...first.price, grossPrice: '95.00' } }],
    });
    expect(result).toContain('GrossPriceProductTradePrice');
    expect(result).not.toContain('AppliedTradeAllowanceCharge');
  });

  it('writes exemption reasons for categories without VAT', () => {
    expectAll(toCii(fixtures.intraCommunitySupply), [
      '<ram:CategoryCode>K</ram:CategoryCode>',
      '<ram:ExemptionReason>Steuerfreie innergemeinschaftliche Lieferung</ram:ExemptionReason>',
      '<ram:CalculatedAmount>0.00</ram:CalculatedAmount>',
    ]);
  });

  it('writes direct debit and card details', () => {
    expectAll(toCii(fixtures.directDebit), [
      '<ram:CreditorReferenceID>DE98ZZZ09999999999</ram:CreditorReferenceID>',
      '<ram:TypeCode>59</ram:TypeCode>',
      '<ram:IBANID>DE75512108001245126199</ram:IBANID>',
      '<ram:DirectDebitMandateID>MANDAT-2026-1</ram:DirectDebitMandateID>',
    ]);
    expectAll(toCii(fixtures.cardPayment), [
      '<ram:ApplicableTradeSettlementFinancialCard>',
      '<ram:ID>1234561234</ram:ID>',
      '<ram:CardholderName>Max Beispiel</ram:CardholderName>',
    ]);
  });

  it('writes no payment means without payment instructions', () => {
    expect(toCii({ ...fixtures.standardRate, payment: undefined })).not.toContain(
      'SpecifiedTradeSettlementPaymentMeans',
    );
  });

  it('translates the tax point date code to UNTDID 2475 (BT-8)', () => {
    expect(TAX_POINT_CODE_TO_CII).toEqual({ '3': '5', '35': '29', '432': '72' });
    expect(toCii({ ...fixtures.standardRate, taxPointDateCode: '35' })).toContain(
      '<ram:DueDateTypeCode>29</ram:DueDateTypeCode>',
    );
    expect(toCii({ ...fixtures.standardRate, taxPointDateCode: '72' })).toContain(
      '<ram:DueDateTypeCode>72</ram:DueDateTypeCode>',
    );
  });

  it('writes a credit note as type code 381 with the original invoice reference', () => {
    const creditNote = toCii(fixtures.creditNote);
    expect(creditNote).toContain('<ram:TypeCode>381</ram:TypeCode>');
    expect(creditNote).toMatch(
      /<ram:InvoiceReferencedDocument>\s*<ram:IssuerAssignedID>RE-2026-00042</,
    );
  });
});
