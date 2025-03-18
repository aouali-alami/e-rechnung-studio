import { detectFormat } from '../detect/detect';
import type {
  Contact,
  CreditTransfer,
  DocumentAllowanceCharge,
  Identifier,
  Invoice,
  InvoiceLine,
  InvoiceNote,
  LineAllowanceCharge,
  Period,
  PostalAddress,
  SupportingDocument,
  VatBreakdown,
} from '../model/invoice';
import {
  group,
  identifierOf,
  InvoiceReadError,
  isTrue,
  moneyOf,
  plain,
  requiredMoney,
  vatCategoryOf,
} from '../model/read-helpers';
import type { CurrencyCode } from '../money/money';
import { decodeXml, parseXml, type XmlNode } from '../xml/read';

const NOTE_WITH_SUBJECT = /^#([A-Za-z0-9]{1,3})#([\s\S]*)$/;

function address(node: XmlNode | undefined): PostalAddress | undefined {
  if (!node) {
    return undefined;
  }
  return {
    line1: node.textAt('StreetName'),
    line2: node.textAt('AdditionalStreetName'),
    line3: node.textAt('AddressLine', 'Line'),
    city: node.textAt('CityName'),
    postCode: node.textAt('PostalZone'),
    countrySubdivision: node.textAt('CountrySubentity'),
    countryCode: node.textAt('Country', 'IdentificationCode') ?? '',
  };
}

function contact(node: XmlNode | undefined): Contact | undefined {
  return group({
    name: node?.textAt('Name'),
    phone: node?.textAt('Telephone'),
    email: node?.textAt('ElectronicMail'),
  });
}

function period(node: XmlNode | undefined): Period | undefined {
  return group({ startDate: node?.textAt('StartDate'), endDate: node?.textAt('EndDate') });
}

/** PartyTaxScheme entries split into the VAT identifier and any other tax registration. */
function taxIds(party: XmlNode | undefined): { vatId?: string; other?: string } {
  const result: { vatId?: string; other?: string } = {};
  for (const scheme of party?.children('PartyTaxScheme') ?? []) {
    const id = scheme.textAt('CompanyID');
    if (scheme.textAt('TaxScheme', 'ID')?.toUpperCase() === 'VAT') {
      result.vatId ??= id;
    } else {
      result.other ??= id;
    }
  }
  return result;
}

function lineAllowanceCharge(node: XmlNode, currency: CurrencyCode): LineAllowanceCharge {
  return {
    amount: requiredMoney(node.child('Amount'), currency, 'cbc:Amount'),
    baseAmount: moneyOf(node.child('BaseAmount'), currency, 'cbc:BaseAmount'),
    percentage: node.textAt('MultiplierFactorNumeric'),
    reason: node.textAt('AllowanceChargeReason'),
    reasonCode: node.textAt('AllowanceChargeReasonCode'),
  };
}

function documentAllowanceCharge(node: XmlNode, currency: CurrencyCode): DocumentAllowanceCharge {
  return {
    ...lineAllowanceCharge(node, currency),
    vatCategory: vatCategoryOf(node.textAt('TaxCategory', 'ID')),
    vatRate: node.textAt('TaxCategory', 'Percent'),
  };
}

function splitAllowanceCharges<T>(
  nodes: XmlNode[],
  map: (node: XmlNode) => T,
): { allowances: T[]; charges: T[] } {
  const allowances: T[] = [];
  const charges: T[] = [];
  for (const node of nodes) {
    (isTrue(node.textAt('ChargeIndicator')) ? charges : allowances).push(map(node));
  }
  return { allowances, charges };
}

function line(node: XmlNode, currency: CurrencyCode, creditNote: boolean): InvoiceLine {
  const quantity = node.child(creditNote ? 'CreditedQuantity' : 'InvoicedQuantity');
  const item = node.child('Item');
  const price = node.child('Price');
  const priceAllowance = price?.child('AllowanceCharge');
  const baseQuantity = price?.child('BaseQuantity');
  const objectReference = node
    .children('DocumentReference')
    .find((reference) => reference.textAt('DocumentTypeCode') === '130');
  const { allowances, charges } = splitAllowanceCharges(node.children('AllowanceCharge'), (entry) =>
    lineAllowanceCharge(entry, currency),
  );
  return {
    id: node.textAt('ID') ?? '', // BT-126
    note: node.textAt('Note'), // BT-127
    objectId: identifierOf(objectReference?.child('ID')), // BT-128
    quantity: quantity?.text() ?? '0', // BT-129
    unitCode: quantity?.attribute('unitCode') ?? '', // BT-130
    netAmount: requiredMoney(
      node.child('LineExtensionAmount'),
      currency,
      'cbc:LineExtensionAmount',
    ), // BT-131
    orderLineReference: node.textAt('OrderLineReference', 'LineID'), // BT-132
    buyerAccountingReference: node.textAt('AccountingCost'), // BT-133
    period: period(node.child('InvoicePeriod')), // BG-26
    allowances, // BG-27
    charges, // BG-28
    price: {
      netPrice: price?.textAt('PriceAmount') ?? '0', // BT-146
      discount: priceAllowance?.textAt('Amount'), // BT-147
      grossPrice: priceAllowance?.textAt('BaseAmount'), // BT-148
      baseQuantity: baseQuantity?.text(), // BT-149
      baseQuantityUnitCode: baseQuantity?.attribute('unitCode'), // BT-150
    },
    vat: {
      category: vatCategoryOf(item?.textAt('ClassifiedTaxCategory', 'ID')), // BT-151
      rate: item?.textAt('ClassifiedTaxCategory', 'Percent'), // BT-152
    },
    item: {
      name: item?.textAt('Name') ?? '', // BT-153
      description: item?.textAt('Description'), // BT-154
      sellerItemId: item?.textAt('SellersItemIdentification', 'ID'), // BT-155
      buyerItemId: item?.textAt('BuyersItemIdentification', 'ID'), // BT-156
      standardItemId: identifierOf(item?.at('StandardItemIdentification', 'ID')), // BT-157
      classifications: (item?.children('CommodityClassification') ?? []).flatMap((entry) => {
        const code = entry.child('ItemClassificationCode');
        const id = identifierOf(code, 'listID');
        return id ? [{ ...id, schemeVersionId: code?.attribute('listVersionID') }] : [];
      }), // BT-158
      originCountryCode: item?.textAt('OriginCountry', 'IdentificationCode'), // BT-159
      attributes: (item?.children('AdditionalItemProperty') ?? []).map((entry) => ({
        name: entry.textAt('Name') ?? '', // BT-160
        value: entry.textAt('Value') ?? '', // BT-161
      })),
    },
  };
}

/** Reads a UBL 2.1 Invoice or CreditNote into the canonical model. */
export function fromUbl(input: Uint8Array | string): Invoice {
  const xml = decodeXml(input);
  const syntax = detectFormat(xml);
  if (syntax !== 'UBL_INVOICE' && syntax !== 'UBL_CREDIT_NOTE') {
    throw new InvoiceReadError('Not a UBL Invoice or CreditNote document');
  }
  const creditNote = syntax === 'UBL_CREDIT_NOTE';
  const { node: doc } = parseXml(xml);
  const currency = doc.textAt('DocumentCurrencyCode') ?? '';
  const vatAccountingCurrency = doc.textAt('TaxCurrencyCode');

  const notes = doc.children('Note').flatMap((note): InvoiceNote[] => {
    const text = note.rawText();
    if (text === undefined) {
      return [];
    }
    const match = NOTE_WITH_SUBJECT.exec(text);
    return [match ? { subjectCode: match[1], text: match[2] ?? '' } : { text }];
  });

  const sellerParty = doc.at('AccountingSupplierParty', 'Party');
  const sellerIds = (sellerParty?.children('PartyIdentification') ?? []).flatMap((entry) => {
    const id = identifierOf(entry.child('ID'));
    return id ? [id] : [];
  });
  // BT-90 travels as a seller identifier with the scheme "SEPA".
  const creditorId = sellerIds.find((id) => id.schemeId === 'SEPA')?.value;
  const sellerTax = taxIds(sellerParty);

  const buyerParty = doc.at('AccountingCustomerParty', 'Party');
  const payeeParty = doc.child('PayeeParty');
  const taxRepresentativeParty = doc.child('TaxRepresentativeParty');
  const deliveryNode = doc.child('Delivery');
  const invoicePeriod = doc.child('InvoicePeriod');

  const supportingDocuments: SupportingDocument[] = [];
  let invoicedObjectId: Identifier | undefined;
  let projectReference = doc.textAt('ProjectReference', 'ID');
  for (const reference of doc.children('AdditionalDocumentReference')) {
    const typeCode = reference.textAt('DocumentTypeCode');
    if (typeCode === '130') {
      invoicedObjectId ??= identifierOf(reference.child('ID'));
    } else if (typeCode === '50' && creditNote) {
      projectReference ??= reference.textAt('ID');
    } else {
      const binary = reference.at('Attachment', 'EmbeddedDocumentBinaryObject');
      const content = binary?.text();
      supportingDocuments.push({
        reference: reference.textAt('ID') ?? '', // BT-122
        description: reference.textAt('DocumentDescription'), // BT-123
        externalLocation: reference.textAt('Attachment', 'ExternalReference', 'URI'), // BT-124
        attachment:
          content === undefined
            ? undefined
            : {
                contentBase64: content.replace(/\s+/g, ''),
                mimeCode: binary?.attribute('mimeCode') ?? '',
                filename: binary?.attribute('filename') ?? '',
              }, // BT-125
      });
    }
  }

  const paymentMeans = doc.children('PaymentMeans');
  const firstMeans = paymentMeans[0];
  const meansCode = firstMeans?.child('PaymentMeansCode');
  const cardNode = paymentMeans.map((means) => means.child('CardAccount')).find(Boolean);
  const mandateNode = paymentMeans.map((means) => means.child('PaymentMandate')).find(Boolean);
  const directDebit = group({
    mandateReference: mandateNode?.textAt('ID'), // BT-89
    creditorId, // BT-90
    debitedAccountId: mandateNode?.textAt('PayerFinancialAccount', 'ID'), // BT-91
  });
  const creditTransfers = paymentMeans.flatMap((means): CreditTransfer[] => {
    const account = means.child('PayeeFinancialAccount');
    const accountId = account?.textAt('ID');
    return accountId === undefined
      ? []
      : [
          {
            accountId, // BT-84
            accountName: account?.textAt('Name'), // BT-85
            serviceProviderId: account?.textAt('FinancialInstitutionBranch', 'ID'), // BT-86
          },
        ];
  });

  const taxTotals = doc.children('TaxTotal');
  const mainTaxTotal =
    taxTotals.find((total) => total.children('TaxSubtotal').length > 0) ??
    taxTotals.find((total) => total.child('TaxAmount')?.attribute('currencyID') === currency) ??
    taxTotals[0];
  const accountingTaxTotal = taxTotals.find(
    (total) =>
      total !== mainTaxTotal &&
      vatAccountingCurrency !== undefined &&
      total.child('TaxAmount')?.attribute('currencyID') === vatAccountingCurrency,
  );
  const vatBreakdown = (mainTaxTotal?.children('TaxSubtotal') ?? []).map(
    (subtotal): VatBreakdown => ({
      taxableAmount: requiredMoney(subtotal.child('TaxableAmount'), currency, 'cbc:TaxableAmount'), // BT-116
      taxAmount: requiredMoney(subtotal.child('TaxAmount'), currency, 'cbc:TaxAmount'), // BT-117
      category: vatCategoryOf(subtotal.textAt('TaxCategory', 'ID')), // BT-118
      rate: subtotal.textAt('TaxCategory', 'Percent'), // BT-119
      exemptionReason: subtotal.textAt('TaxCategory', 'TaxExemptionReason'), // BT-120
      exemptionReasonCode: subtotal.textAt('TaxCategory', 'TaxExemptionReasonCode'), // BT-121
    }),
  );

  const monetary = doc.child('LegalMonetaryTotal');
  const { allowances, charges } = splitAllowanceCharges(doc.children('AllowanceCharge'), (entry) =>
    documentAllowanceCharge(entry, currency),
  );

  const invoice: Invoice = {
    number: doc.textAt('ID') ?? '', // BT-1
    issueDate: doc.textAt('IssueDate') ?? '', // BT-2
    typeCode: doc.textAt(creditNote ? 'CreditNoteTypeCode' : 'InvoiceTypeCode') ?? '', // BT-3
    currency, // BT-5
    vatAccountingCurrency, // BT-6
    taxPointDate: doc.textAt('TaxPointDate'), // BT-7
    taxPointDateCode: invoicePeriod?.textAt('DescriptionCode'), // BT-8
    dueDate:
      doc.textAt('DueDate') ??
      paymentMeans.map((means) => means.textAt('PaymentDueDate')).find(Boolean), // BT-9
    buyerReference: doc.textAt('BuyerReference'), // BT-10
    projectReference, // BT-11
    contractReference: doc.textAt('ContractDocumentReference', 'ID'), // BT-12
    // "NA" is the placeholder toUbl writes when only the sales order reference (BT-14) is known.
    purchaseOrderReference:
      doc.textAt('OrderReference', 'ID') === 'NA' && doc.textAt('OrderReference', 'SalesOrderID')
        ? undefined
        : doc.textAt('OrderReference', 'ID'), // BT-13
    salesOrderReference: doc.textAt('OrderReference', 'SalesOrderID'), // BT-14
    receivingAdviceReference: doc.textAt('ReceiptDocumentReference', 'ID'), // BT-15
    despatchAdviceReference: doc.textAt('DespatchDocumentReference', 'ID'), // BT-16
    tenderOrLotReference: doc.textAt('OriginatorDocumentReference', 'ID'), // BT-17
    invoicedObjectId, // BT-18
    buyerAccountingReference: doc.textAt('AccountingCost'), // BT-19
    paymentTerms: doc.at('PaymentTerms', 'Note')?.rawText(), // BT-20
    notes, // BG-1
    process: {
      businessProcessType: doc.textAt('ProfileID'), // BT-23
      specificationIdentifier: doc.textAt('CustomizationID') ?? '', // BT-24
    },
    precedingInvoices: doc.children('BillingReference').flatMap((reference) => {
      const number = reference.textAt('InvoiceDocumentReference', 'ID');
      return number === undefined
        ? []
        : [{ number, issueDate: reference.textAt('InvoiceDocumentReference', 'IssueDate') }];
    }), // BG-3
    seller: {
      name: sellerParty?.textAt('PartyLegalEntity', 'RegistrationName') ?? '', // BT-27
      tradingName: sellerParty?.textAt('PartyName', 'Name'), // BT-28
      identifiers: sellerIds.filter((id) => id.schemeId !== 'SEPA'), // BT-29
      legalRegistrationId: identifierOf(sellerParty?.at('PartyLegalEntity', 'CompanyID')), // BT-30
      vatId: sellerTax.vatId, // BT-31
      taxRegistrationId: sellerTax.other, // BT-32
      additionalLegalInfo: sellerParty?.textAt('PartyLegalEntity', 'CompanyLegalForm'), // BT-33
      electronicAddress: identifierOf(sellerParty?.child('EndpointID')), // BT-34
      address: address(sellerParty?.child('PostalAddress')) ?? { countryCode: '' }, // BG-5
      contact: contact(sellerParty?.child('Contact')), // BG-6
    },
    buyer: {
      name: buyerParty?.textAt('PartyLegalEntity', 'RegistrationName') ?? '', // BT-44
      tradingName: buyerParty?.textAt('PartyName', 'Name'), // BT-45
      identifier: identifierOf(buyerParty?.at('PartyIdentification', 'ID')), // BT-46
      legalRegistrationId: identifierOf(buyerParty?.at('PartyLegalEntity', 'CompanyID')), // BT-47
      vatId: taxIds(buyerParty).vatId, // BT-48
      electronicAddress: identifierOf(buyerParty?.child('EndpointID')), // BT-49
      address: address(buyerParty?.child('PostalAddress')) ?? { countryCode: '' }, // BG-8
      contact: contact(buyerParty?.child('Contact')), // BG-9
    },
    payee: payeeParty
      ? {
          name: payeeParty.textAt('PartyName', 'Name') ?? '', // BT-59
          identifier: identifierOf(payeeParty.at('PartyIdentification', 'ID')), // BT-60
          legalRegistrationId: identifierOf(payeeParty.at('PartyLegalEntity', 'CompanyID')), // BT-61
        }
      : undefined,
    taxRepresentative: taxRepresentativeParty
      ? {
          name: taxRepresentativeParty.textAt('PartyName', 'Name') ?? '', // BT-62
          vatId: taxIds(taxRepresentativeParty).vatId ?? '', // BT-63
          address: address(taxRepresentativeParty.child('PostalAddress')) ?? { countryCode: '' }, // BG-12
        }
      : undefined,
    delivery: group({
      partyName: deliveryNode?.textAt('DeliveryParty', 'PartyName', 'Name'), // BT-70
      locationId: identifierOf(deliveryNode?.at('DeliveryLocation', 'ID')), // BT-71
      actualDeliveryDate: deliveryNode?.textAt('ActualDeliveryDate'), // BT-72
      address: address(deliveryNode?.at('DeliveryLocation', 'Address')), // BG-15
    }),
    invoicingPeriod: period(invoicePeriod), // BG-14
    payment: firstMeans
      ? {
          meansCode: meansCode?.text() ?? '', // BT-81
          meansText: paymentMeans
            .map((means) => means.child('PaymentMeansCode')?.attribute('name'))
            .find(Boolean), // BT-82
          remittanceInformation: paymentMeans
            .map((means) => means.textAt('PaymentID'))
            .find(Boolean), // BT-83
          creditTransfers, // BG-17
          card: cardNode
            ? {
                primaryAccountNumber: cardNode.textAt('PrimaryAccountNumberID') ?? '', // BT-87
                holderName: cardNode.textAt('HolderName'), // BT-88
                networkId: networkIdOf(cardNode),
              }
            : undefined,
          directDebit, // BG-19
        }
      : undefined,
    allowances, // BG-20
    charges, // BG-21
    totals: {
      lineNetTotal: requiredMoney(
        monetary?.child('LineExtensionAmount'),
        currency,
        'cbc:LineExtensionAmount',
      ), // BT-106
      allowanceTotal: moneyOf(
        monetary?.child('AllowanceTotalAmount'),
        currency,
        'cbc:AllowanceTotalAmount',
      ), // BT-107
      chargeTotal: moneyOf(monetary?.child('ChargeTotalAmount'), currency, 'cbc:ChargeTotalAmount'), // BT-108
      totalWithoutVat: requiredMoney(
        monetary?.child('TaxExclusiveAmount'),
        currency,
        'cbc:TaxExclusiveAmount',
      ), // BT-109
      vatTotal: moneyOf(mainTaxTotal?.child('TaxAmount'), currency, 'cbc:TaxAmount'), // BT-110
      vatTotalInAccountingCurrency: moneyOf(
        accountingTaxTotal?.child('TaxAmount'),
        vatAccountingCurrency ?? currency,
        'cbc:TaxAmount',
      ), // BT-111
      totalWithVat: requiredMoney(
        monetary?.child('TaxInclusiveAmount'),
        currency,
        'cbc:TaxInclusiveAmount',
      ), // BT-112
      paidAmount: moneyOf(monetary?.child('PrepaidAmount'), currency, 'cbc:PrepaidAmount'), // BT-113
      roundingAmount: moneyOf(
        monetary?.child('PayableRoundingAmount'),
        currency,
        'cbc:PayableRoundingAmount',
      ), // BT-114
      amountDue: requiredMoney(monetary?.child('PayableAmount'), currency, 'cbc:PayableAmount'), // BT-115
    },
    vatBreakdown, // BG-23
    supportingDocuments, // BG-24
    lines: doc
      .children(creditNote ? 'CreditNoteLine' : 'InvoiceLine')
      .map((entry) => line(entry, currency, creditNote)), // BG-25
  };
  return plain(invoice);
}

/** UBL-only element; the placeholder that `toUbl` writes for cards without a network is not kept. */
function networkIdOf(card: XmlNode): string | undefined {
  const value = card.textAt('NetworkID');
  return value === 'mapped-from-cii' ? undefined : value;
}
