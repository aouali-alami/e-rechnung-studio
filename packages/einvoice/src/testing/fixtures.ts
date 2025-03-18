import { calculateInvoice } from '../calc/totals';
import {
  type Invoice,
  type InvoiceDraft,
  type InvoiceLineDraft,
  PEPPOL_BILLING_PROCESS_ID,
  type VatCategoryCode,
  XRECHNUNG_SPECIFICATION_ID,
} from '../model/invoice';
import { money } from '../money/money';

/**
 * Complete, fictional XRechnung invoices, one per supported tax case.
 * Every fixture is validated by the KoSIT validator in `*.kosit.spec.ts`.
 */

function item(
  id: string,
  name: string,
  quantity: string,
  unitCode: string,
  netPrice: string,
  category: VatCategoryCode = 'S',
  rate = '19',
): InvoiceLineDraft {
  return {
    id,
    quantity,
    unitCode,
    allowances: [],
    charges: [],
    price: { netPrice },
    vat: { category, rate },
    item: { name, classifications: [], attributes: [] },
  };
}

function base(overrides: Partial<InvoiceDraft>): InvoiceDraft {
  return {
    number: 'RE-2026-00042',
    issueDate: '2025-04-01',
    dueDate: '2025-04-15',
    typeCode: '380',
    currency: 'EUR',
    buyerReference: '04011000-12345-06',
    paymentTerms: 'Zahlbar innerhalb von 14 Tagen ohne Abzug.',
    notes: [],
    process: {
      businessProcessType: PEPPOL_BILLING_PROCESS_ID,
      specificationIdentifier: XRECHNUNG_SPECIFICATION_ID,
    },
    precedingInvoices: [],
    seller: {
      name: 'Muster Werkstatt GmbH',
      identifiers: [],
      legalRegistrationId: { value: 'HRB 123456' },
      vatId: 'DE123456789',
      electronicAddress: { value: 'rechnung@muster-werkstatt.example', schemeId: 'EM' },
      address: {
        line1: 'Musterstraße 1',
        city: 'Musterstadt',
        postCode: '12345',
        countryCode: 'DE',
      },
      contact: {
        name: 'Erika Mustermann',
        phone: '+49 30 1234567',
        email: 'buchhaltung@muster-werkstatt.example',
      },
    },
    buyer: {
      name: 'Beispiel Kunde AG',
      electronicAddress: { value: 'eingang@beispiel-kunde.example', schemeId: 'EM' },
      address: {
        line1: 'Beispielweg 2',
        city: 'Beispielstadt',
        postCode: '54321',
        countryCode: 'DE',
      },
    },
    delivery: { actualDeliveryDate: '2026-09-28' },
    payment: {
      meansCode: '58',
      remittanceInformation: 'RE-2026-00042',
      creditTransfers: [
        {
          accountId: 'DE75512108001245126199',
          accountName: 'Muster Werkstatt GmbH',
          serviceProviderId: 'SOGEDEFFXXX',
        },
      ],
    },
    allowances: [],
    charges: [],
    supportingDocuments: [],
    lines: [item('1', 'Webentwicklung', '8', 'HUR', '95.00')],
    ...overrides,
  };
}

export const fixtureDrafts = {
  standardRate: base({}),

  reducedRate: base({
    lines: [item('1', 'Fachbuch', '3', 'C62', '24.90', 'S', '7')],
  }),

  mixedRates: base({
    lines: [
      item('1', 'Beratung', '2.5', 'HUR', '120.00', 'S', '19'),
      item('2', 'Fachbuch', '3', 'C62', '19.99', 'S', '7'),
      item('3', 'Versandmaterial', '7', 'C62', '1.115', 'S', '19'),
    ],
  }),

  reverseCharge: base({
    buyer: {
      name: 'Exemple Client SARL',
      vatId: 'FR12345678901',
      electronicAddress: { value: 'factures@exemple-client.example', schemeId: 'EM' },
      address: { line1: '2 Rue Exemple', city: 'Paris', postCode: '75001', countryCode: 'FR' },
    },
    lines: [item('1', 'Softwareentwicklung', '10', 'HUR', '150.00', 'AE', '0')],
    vatExemptions: {
      AE: { reason: 'Steuerschuldnerschaft des Leistungsempfängers (Reverse charge)' },
    },
  }),

  intraCommunitySupply: base({
    buyer: {
      name: 'Voorbeeld Klant BV',
      vatId: 'NL123456789B01',
      electronicAddress: { value: 'facturen@voorbeeld-klant.example', schemeId: 'EM' },
      address: { line1: 'Voorbeeldstraat 3', city: 'Utrecht', postCode: '3511', countryCode: 'NL' },
    },
    delivery: {
      actualDeliveryDate: '2026-09-28',
      address: { line1: 'Voorbeeldstraat 3', city: 'Utrecht', postCode: '3511', countryCode: 'NL' },
    },
    lines: [item('1', 'Werkzeugsatz', '5', 'C62', '500.00', 'K', '0')],
    vatExemptions: { K: { reason: 'Steuerfreie innergemeinschaftliche Lieferung' } },
  }),

  smallBusiness: base({
    seller: {
      ...base({}).seller,
      vatId: undefined,
      taxRegistrationId: '12/345/67890',
    },
    lines: [item('1', 'Reparatur', '1', 'C62', '80.00', 'E', '0')],
    vatExemptions: { E: { reason: 'Kein Ausweis von Umsatzsteuer gemäß § 19 UStG' } },
  }),

  allowancesAndCharges: base({
    lines: [
      {
        ...item('1', 'Beratung', '10', 'HUR', '100.00', 'S', '19'),
        allowances: [{ amount: money(5000, 'EUR'), reason: 'Mengenrabatt' }],
        charges: [{ amount: money(2500, 'EUR'), reason: 'Eilzuschlag' }],
      },
      item('2', 'Fachbuch', '20', 'C62', '25.00', 'S', '7'),
    ],
    allowances: [
      { amount: money(10000, 'EUR'), vatCategory: 'S', vatRate: '19', reason: 'Treuerabatt' },
    ],
    charges: [{ amount: money(2000, 'EUR'), vatCategory: 'S', vatRate: '7', reason: 'Versand' }],
    paidAmount: money(10000, 'EUR'),
  }),

  creditNote: base({
    number: 'GS-2026-00003',
    typeCode: '381',
    precedingInvoices: [{ number: 'RE-2026-00042', issueDate: '2025-04-01' }],
    lines: [item('1', 'Webentwicklung', '8', 'HUR', '95.00')],
  }),

  negativeLine: base({
    lines: [
      item('1', 'Beratung', '10', 'HUR', '100.00', 'S', '19'),
      item('2', 'Rücknahme Leihgerät', '-3', 'C62', '0.335', 'S', '19'),
    ],
  }),

  /** Sets every field of the model that a credit transfer invoice can carry. */
  comprehensive: base({
    vatAccountingCurrency: 'CHF',
    vatTotalInAccountingCurrency: money(13500, 'CHF'),
    taxPointDate: '2026-09-28',
    projectReference: 'PRJ-7',
    contractReference: 'V-2026-11',
    purchaseOrderReference: 'B-4711',
    salesOrderReference: 'AB-815',
    receivingAdviceReference: 'WE-33',
    despatchAdviceReference: 'LS-99',
    tenderOrLotReference: 'LOS-2',
    invoicedObjectId: { value: 'ZAEHLER-1', schemeId: 'AVE' },
    buyerAccountingReference: 'KST-100',
    notes: [
      { subjectCode: 'AAI', text: 'Vielen Dank für Ihren Auftrag.' },
      { text: 'Zweiter Hinweis' },
    ],
    precedingInvoices: [
      { number: 'RE-2026-00010', issueDate: '2026-08-01' },
      { number: 'RE-2026-00011' },
    ],
    seller: {
      name: 'Muster Werkstatt GmbH',
      tradingName: 'Muster Werkstatt',
      // Plain identifiers first: the CII schema orders ram:ID before ram:GlobalID.
      identifiers: [{ value: 'LIEF-55' }, { value: '4000001123452', schemeId: '0088' }],
      legalRegistrationId: { value: 'HRB 123456', schemeId: '0204' },
      vatId: 'DE123456789',
      taxRegistrationId: '12/345/67890',
      additionalLegalInfo: 'Amtsgericht Musterstadt, Geschäftsführerin: Erika Mustermann',
      electronicAddress: { value: 'rechnung@muster-werkstatt.example', schemeId: 'EM' },
      address: {
        line1: 'Musterstraße 1',
        line2: 'Hof 2',
        line3: 'Aufgang B',
        city: 'Musterstadt',
        postCode: '12345',
        countrySubdivision: 'Berlin',
        countryCode: 'DE',
      },
      contact: {
        name: 'Erika Mustermann',
        phone: '+49 30 1234567',
        email: 'buchhaltung@muster-werkstatt.example',
      },
    },
    buyer: {
      name: 'Stadt Beispielstadt',
      tradingName: 'Beispielstadt Bauamt',
      identifier: { value: 'KD-1001' },
      legalRegistrationId: { value: '04011000-12345-06', schemeId: '0204' },
      vatId: 'DE987654321',
      electronicAddress: { value: '04011000-12345-06', schemeId: '0204' },
      address: {
        line1: 'Rathausplatz 1',
        line2: 'Zimmer 12',
        line3: 'Poststelle',
        city: 'Beispielstadt',
        postCode: '54321',
        countrySubdivision: 'Hessen',
        countryCode: 'DE',
      },
      contact: {
        name: 'Max Beispiel',
        phone: '+49 69 7654321',
        email: 'bauamt@beispielstadt.example',
      },
    },
    payee: {
      name: 'Muster Factoring GmbH',
      identifier: { value: 'FACT-9' },
      legalRegistrationId: { value: 'HRB 654321' },
    },
    taxRepresentative: {
      name: 'Muster Steuerberatung',
      vatId: 'DE111222333',
      address: { line1: 'Kanzleiweg 5', city: 'Musterstadt', postCode: '12345', countryCode: 'DE' },
    },
    delivery: {
      partyName: 'Bauhof Beispielstadt',
      locationId: { value: '4000001987658', schemeId: '0088' },
      actualDeliveryDate: '2026-09-28',
      address: {
        line1: 'Bauhofstraße 9',
        line2: 'Tor 3',
        line3: 'Halle 1',
        city: 'Beispielstadt',
        postCode: '54321',
        countrySubdivision: 'Hessen',
        countryCode: 'DE',
      },
    },
    invoicingPeriod: { startDate: '2026-09-01', endDate: '2026-09-30' },
    payment: {
      meansCode: '58',
      meansText: 'SEPA-Überweisung',
      remittanceInformation: 'RE-2026-00042',
      creditTransfers: [
        {
          accountId: 'DE75512108001245126199',
          accountName: 'Muster Werkstatt GmbH',
          serviceProviderId: 'SOGEDEFFXXX',
        },
        { accountId: 'DE12500105170648489890' },
      ],
    },
    allowances: [
      {
        amount: money(1000, 'EUR'),
        baseAmount: money(10000, 'EUR'),
        percentage: '10',
        vatCategory: 'S',
        vatRate: '19',
        reason: 'Treuerabatt',
        reasonCode: '95',
      },
    ],
    charges: [
      {
        amount: money(500, 'EUR'),
        baseAmount: money(10000, 'EUR'),
        percentage: '5',
        vatCategory: 'S',
        vatRate: '19',
        reason: 'Fracht',
        reasonCode: 'FC',
      },
    ],
    supportingDocuments: [
      {
        reference: 'Stundennachweis',
        description: 'Aufstellung der geleisteten Stunden',
        externalLocation: 'https://muster-werkstatt.example/nachweise/42',
      },
      {
        reference: 'Anlage-1',
        attachment: {
          contentBase64: 'SGFsbG8gV2VsdA==',
          mimeCode: 'text/csv',
          filename: 'anlage.csv',
        },
      },
    ],
    paidAmount: money(5000, 'EUR'),
    lines: [
      {
        id: '1',
        note: 'Leistungszeitraum September',
        objectId: { value: 'OBJ-1', schemeId: 'AVE' },
        quantity: '10',
        unitCode: 'HUR',
        orderLineReference: '10',
        buyerAccountingReference: 'KST-101',
        period: { startDate: '2026-09-01', endDate: '2026-09-30' },
        allowances: [
          {
            amount: money(500, 'EUR'),
            baseAmount: money(5000, 'EUR'),
            percentage: '10',
            reason: 'Rabatt',
            reasonCode: '95',
          },
        ],
        charges: [{ amount: money(250, 'EUR'), reason: 'Zuschlag', reasonCode: 'FC' }],
        price: {
          netPrice: '70.00',
          discount: '5.00',
          grossPrice: '75.00',
          baseQuantity: '1',
          baseQuantityUnitCode: 'HUR',
        },
        vat: { category: 'S', rate: '19' },
        item: {
          name: 'Instandsetzung',
          description: 'Instandsetzung der Hebebühne',
          sellerItemId: 'ART-1',
          buyerItemId: 'MAT-9',
          standardItemId: { value: '4000001000012', schemeId: '0160' },
          classifications: [{ value: '72000000', schemeId: 'STI', schemeVersionId: '2008' }],
          originCountryCode: 'DE',
          attributes: [{ name: 'Farbe', value: 'blau' }],
        },
      },
    ],
  }),

  directDebit: base({
    payment: {
      meansCode: '59',
      creditTransfers: [],
      directDebit: {
        mandateReference: 'MANDAT-2026-1',
        creditorId: 'DE98ZZZ09999999999',
        debitedAccountId: 'DE75512108001245126199',
      },
    },
  }),

  cardPayment: base({
    payment: {
      meansCode: '48',
      creditTransfers: [],
      card: { primaryAccountNumber: '1234561234', holderName: 'Max Beispiel' },
    },
  }),
} satisfies Record<string, InvoiceDraft>;

export type FixtureName = keyof typeof fixtureDrafts;

export const fixtures = Object.fromEntries(
  Object.entries(fixtureDrafts).map(([name, draft]) => [name, calculateInvoice(draft)]),
) as Record<FixtureName, Invoice>;
