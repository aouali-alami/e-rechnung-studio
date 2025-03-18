import { detectFormat } from '../detect/detect';
import type {
  Contact,
  CreditTransfer,
  DocumentAllowanceCharge,
  Identifier,
  Invoice,
  InvoiceLine,
  IsoDate,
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
import { TAX_POINT_CODE_TO_CII } from './write';

const TAX_POINT_CODE_FROM_CII: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(TAX_POINT_CODE_TO_CII).map(([semantic, cii]) => [cii, semantic]),
);

/** Format 102 (CCYYMMDD) to ISO; other values are kept so the validator can report them. */
function isoDate(node: XmlNode | undefined): IsoDate | undefined {
  const text = (node?.child('DateTimeString') ?? node?.child('DateString'))?.text();
  if (text === undefined) {
    return undefined;
  }
  return /^\d{8}$/.test(text)
    ? `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6, 8)}`
    : text;
}

function address(node: XmlNode | undefined): PostalAddress | undefined {
  if (!node) {
    return undefined;
  }
  return {
    line1: node.textAt('LineOne'),
    line2: node.textAt('LineTwo'),
    line3: node.textAt('LineThree'),
    city: node.textAt('CityName'),
    postCode: node.textAt('PostcodeCode'),
    countrySubdivision: node.textAt('CountrySubDivisionName'),
    countryCode: node.textAt('CountryID') ?? '',
  };
}

function contact(node: XmlNode | undefined): Contact | undefined {
  return group({
    name: node?.textAt('PersonName') ?? node?.textAt('DepartmentName'),
    phone: node?.textAt('TelephoneUniversalCommunication', 'CompleteNumber'),
    email: node?.textAt('EmailURIUniversalCommunication', 'URIID'),
  });
}

function period(node: XmlNode | undefined): Period | undefined {
  return group({
    startDate: isoDate(node?.child('StartDateTime')),
    endDate: isoDate(node?.child('EndDateTime')),
  });
}

/** Plain IDs first, then GlobalIDs: the order in which `toCii` writes them. */
function partyIds(party: XmlNode | undefined): Identifier[] {
  return [...(party?.children('ID') ?? []), ...(party?.children('GlobalID') ?? [])].flatMap(
    (node) => {
      const id = identifierOf(node);
      return id ? [id] : [];
    },
  );
}

function taxRegistration(party: XmlNode | undefined, schemeId: string): string | undefined {
  return party
    ?.children('SpecifiedTaxRegistration')
    .map((registration) => registration.child('ID'))
    .find((id) => id?.attribute('schemeID') === schemeId)
    ?.text();
}

function lineAllowanceCharge(node: XmlNode, currency: CurrencyCode): LineAllowanceCharge {
  return {
    amount: requiredMoney(node.child('ActualAmount'), currency, 'ram:ActualAmount'),
    baseAmount: moneyOf(node.child('BasisAmount'), currency, 'ram:BasisAmount'),
    percentage: node.textAt('CalculationPercent'),
    reason: node.textAt('Reason'),
    reasonCode: node.textAt('ReasonCode'),
  };
}

function documentAllowanceCharge(node: XmlNode, currency: CurrencyCode): DocumentAllowanceCharge {
  return {
    ...lineAllowanceCharge(node, currency),
    vatCategory: vatCategoryOf(node.textAt('CategoryTradeTax', 'CategoryCode')),
    vatRate: node.textAt('CategoryTradeTax', 'RateApplicablePercent'),
  };
}

function splitAllowanceCharges<T>(
  nodes: XmlNode[],
  map: (node: XmlNode) => T,
): { allowances: T[]; charges: T[] } {
  const allowances: T[] = [];
  const charges: T[] = [];
  for (const node of nodes) {
    (isTrue(node.textAt('ChargeIndicator', 'Indicator')) ? charges : allowances).push(map(node));
  }
  return { allowances, charges };
}

function line(node: XmlNode, currency: CurrencyCode): InvoiceLine {
  const product = node.child('SpecifiedTradeProduct');
  const agreement = node.child('SpecifiedLineTradeAgreement');
  const settlement = node.child('SpecifiedLineTradeSettlement');
  const quantity = node.at('SpecifiedLineTradeDelivery', 'BilledQuantity');
  const netPrice = agreement?.child('NetPriceProductTradePrice');
  const grossPrice = agreement?.child('GrossPriceProductTradePrice');
  const baseQuantity = netPrice?.child('BasisQuantity') ?? grossPrice?.child('BasisQuantity');
  const tax = settlement?.child('ApplicableTradeTax');
  const objectReference = settlement
    ?.children('AdditionalReferencedDocument')
    .find((reference) => reference.textAt('TypeCode') === '130');
  const objectValue = objectReference?.textAt('IssuerAssignedID');
  const { allowances, charges } = splitAllowanceCharges(
    settlement?.children('SpecifiedTradeAllowanceCharge') ?? [],
    (entry) => lineAllowanceCharge(entry, currency),
  );
  return {
    id: node.textAt('AssociatedDocumentLineDocument', 'LineID') ?? '', // BT-126
    note: node.textAt('AssociatedDocumentLineDocument', 'IncludedNote', 'Content'), // BT-127
    objectId:
      objectValue === undefined
        ? undefined
        : { value: objectValue, schemeId: objectReference?.textAt('ReferenceTypeCode') }, // BT-128
    quantity: quantity?.text() ?? '0', // BT-129
    unitCode: quantity?.attribute('unitCode') ?? '', // BT-130
    netAmount: requiredMoney(
      settlement?.at('SpecifiedTradeSettlementLineMonetarySummation', 'LineTotalAmount'),
      currency,
      'ram:LineTotalAmount',
    ), // BT-131
    orderLineReference: agreement?.textAt('BuyerOrderReferencedDocument', 'LineID'), // BT-132
    buyerAccountingReference: settlement?.textAt('ReceivableSpecifiedTradeAccountingAccount', 'ID'), // BT-133
    period: period(settlement?.child('BillingSpecifiedPeriod')), // BG-26
    allowances, // BG-27
    charges, // BG-28
    price: {
      netPrice: netPrice?.textAt('ChargeAmount') ?? '0', // BT-146
      discount: grossPrice?.textAt('AppliedTradeAllowanceCharge', 'ActualAmount'), // BT-147
      grossPrice: grossPrice?.textAt('ChargeAmount'), // BT-148
      baseQuantity: baseQuantity?.text(), // BT-149
      baseQuantityUnitCode: baseQuantity?.attribute('unitCode'), // BT-150
    },
    vat: {
      category: vatCategoryOf(tax?.textAt('CategoryCode')), // BT-151
      rate: tax?.textAt('RateApplicablePercent'), // BT-152
    },
    item: {
      name: product?.textAt('Name') ?? '', // BT-153
      description: product?.textAt('Description'), // BT-154
      sellerItemId: product?.textAt('SellerAssignedID'), // BT-155
      buyerItemId: product?.textAt('BuyerAssignedID'), // BT-156
      standardItemId: identifierOf(product?.child('GlobalID')), // BT-157
      classifications: (product?.children('DesignatedProductClassification') ?? []).flatMap(
        (entry) => {
          const code = entry.child('ClassCode');
          const id = identifierOf(code, 'listID');
          return id ? [{ ...id, schemeVersionId: code?.attribute('listVersionID') }] : [];
        },
      ), // BT-158
      originCountryCode: product?.textAt('OriginTradeCountry', 'ID'), // BT-159
      attributes: (product?.children('ApplicableProductCharacteristic') ?? []).map((entry) => ({
        name: entry.textAt('Description') ?? '', // BT-160
        value: entry.textAt('Value') ?? '', // BT-161
      })),
    },
  };
}

/** Reads a UN/CEFACT Cross Industry Invoice into the canonical model. */
export function fromCii(input: Uint8Array | string): Invoice {
  const xml = decodeXml(input);
  if (detectFormat(xml) !== 'CII') {
    throw new InvoiceReadError('Not a Cross Industry Invoice document');
  }
  const { node: doc } = parseXml(xml);
  const context = doc.child('ExchangedDocumentContext');
  const header = doc.child('ExchangedDocument');
  const transaction = doc.child('SupplyChainTradeTransaction');
  const agreement = transaction?.child('ApplicableHeaderTradeAgreement');
  const deliveryNode = transaction?.child('ApplicableHeaderTradeDelivery');
  const settlement = transaction?.child('ApplicableHeaderTradeSettlement');

  const currency = settlement?.textAt('InvoiceCurrencyCode') ?? '';
  const vatAccountingCurrency = settlement?.textAt('TaxCurrencyCode');

  const seller = agreement?.child('SellerTradeParty');
  const buyer = agreement?.child('BuyerTradeParty');
  const taxRepresentative = agreement?.child('SellerTaxRepresentativeTradeParty');
  const payee = settlement?.child('PayeeTradeParty');
  const shipTo = deliveryNode?.child('ShipToTradeParty');

  const supportingDocuments: SupportingDocument[] = [];
  let tenderOrLotReference: string | undefined;
  let invoicedObjectId: Identifier | undefined;
  for (const reference of agreement?.children('AdditionalReferencedDocument') ?? []) {
    const typeCode = reference.textAt('TypeCode');
    const id = reference.textAt('IssuerAssignedID');
    if (typeCode === '50') {
      tenderOrLotReference ??= id;
    } else if (typeCode === '130') {
      invoicedObjectId ??=
        id === undefined
          ? undefined
          : { value: id, schemeId: reference.textAt('ReferenceTypeCode') };
    } else {
      const binary = reference.child('AttachmentBinaryObject');
      const content = binary?.text();
      supportingDocuments.push({
        reference: id ?? '', // BT-122
        description: reference.textAt('Name'), // BT-123
        externalLocation: reference.textAt('URIID'), // BT-124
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

  const paymentMeans = settlement?.children('SpecifiedTradeSettlementPaymentMeans') ?? [];
  const firstMeans = paymentMeans[0];
  const cardNode = paymentMeans
    .map((means) => means.child('ApplicableTradeSettlementFinancialCard'))
    .find(Boolean);
  const terms = settlement?.children('SpecifiedTradePaymentTerms') ?? [];
  const directDebit = group({
    mandateReference: terms.map((term) => term.textAt('DirectDebitMandateID')).find(Boolean), // BT-89
    creditorId: settlement?.textAt('CreditorReferenceID'), // BT-90
    debitedAccountId: paymentMeans
      .map((means) => means.textAt('PayerPartyDebtorFinancialAccount', 'IBANID'))
      .find(Boolean), // BT-91
  });
  const creditTransfers = paymentMeans.flatMap((means): CreditTransfer[] => {
    const account = means.child('PayeePartyCreditorFinancialAccount');
    const accountId = account?.textAt('IBANID') ?? account?.textAt('ProprietaryID');
    return accountId === undefined
      ? []
      : [
          {
            accountId, // BT-84
            accountName: account?.textAt('AccountName'), // BT-85
            serviceProviderId: means.textAt('PayeeSpecifiedCreditorFinancialInstitution', 'BICID'), // BT-86
          },
        ];
  });
  const remittanceInformation = settlement?.textAt('PaymentReference');
  const payment =
    firstMeans || directDebit || remittanceInformation !== undefined
      ? {
          meansCode: firstMeans?.textAt('TypeCode') ?? '', // BT-81
          meansText: paymentMeans.map((means) => means.textAt('Information')).find(Boolean), // BT-82
          remittanceInformation, // BT-83
          creditTransfers, // BG-17
          card: cardNode
            ? {
                primaryAccountNumber: cardNode.textAt('ID') ?? '', // BT-87
                holderName: cardNode.textAt('CardholderName'), // BT-88
              }
            : undefined,
          directDebit, // BG-19
        }
      : undefined;

  const tradeTaxes = settlement?.children('ApplicableTradeTax') ?? [];
  const vatBreakdown = tradeTaxes.map((tax): VatBreakdown => ({
    taxableAmount: requiredMoney(tax.child('BasisAmount'), currency, 'ram:BasisAmount'), // BT-116
    taxAmount: requiredMoney(tax.child('CalculatedAmount'), currency, 'ram:CalculatedAmount'), // BT-117
    category: vatCategoryOf(tax.textAt('CategoryCode')), // BT-118
    rate: tax.textAt('RateApplicablePercent'), // BT-119
    exemptionReason: tax.textAt('ExemptionReason'), // BT-120
    exemptionReasonCode: tax.textAt('ExemptionReasonCode'), // BT-121
  }));
  const taxPointCode = tradeTaxes.map((tax) => tax.textAt('DueDateTypeCode')).find(Boolean);

  const summation = settlement?.child('SpecifiedTradeSettlementHeaderMonetarySummation');
  const taxTotals = summation?.children('TaxTotalAmount') ?? [];
  const vatTotalNode =
    taxTotals.find((total) => total.attribute('currencyID') === currency) ??
    taxTotals.find((total) => total.attribute('currencyID') !== vatAccountingCurrency) ??
    taxTotals[0];
  const accountingVatTotalNode = taxTotals.find(
    (total) =>
      total !== vatTotalNode &&
      vatAccountingCurrency !== undefined &&
      total.attribute('currencyID') === vatAccountingCurrency,
  );

  const { allowances, charges } = splitAllowanceCharges(
    settlement?.children('SpecifiedTradeAllowanceCharge') ?? [],
    (entry) => documentAllowanceCharge(entry, currency),
  );

  const invoice: Invoice = {
    number: header?.textAt('ID') ?? '', // BT-1
    issueDate: isoDate(header?.child('IssueDateTime')) ?? '', // BT-2
    typeCode: header?.textAt('TypeCode') ?? '', // BT-3
    currency, // BT-5
    vatAccountingCurrency, // BT-6
    taxPointDate: tradeTaxes.map((tax) => isoDate(tax.child('TaxPointDate'))).find(Boolean), // BT-7
    taxPointDateCode:
      taxPointCode === undefined
        ? undefined
        : (TAX_POINT_CODE_FROM_CII[taxPointCode] ?? taxPointCode), // BT-8
    dueDate: terms.map((term) => isoDate(term.child('DueDateDateTime'))).find(Boolean), // BT-9
    buyerReference: agreement?.textAt('BuyerReference'), // BT-10
    projectReference: agreement?.textAt('SpecifiedProcuringProject', 'ID'), // BT-11
    contractReference: agreement?.textAt('ContractReferencedDocument', 'IssuerAssignedID'), // BT-12
    purchaseOrderReference: agreement?.textAt('BuyerOrderReferencedDocument', 'IssuerAssignedID'), // BT-13
    salesOrderReference: agreement?.textAt('SellerOrderReferencedDocument', 'IssuerAssignedID'), // BT-14
    receivingAdviceReference: deliveryNode?.textAt(
      'ReceivingAdviceReferencedDocument',
      'IssuerAssignedID',
    ), // BT-15
    despatchAdviceReference: deliveryNode?.textAt(
      'DespatchAdviceReferencedDocument',
      'IssuerAssignedID',
    ), // BT-16
    tenderOrLotReference, // BT-17
    invoicedObjectId, // BT-18
    buyerAccountingReference: settlement?.textAt('ReceivableSpecifiedTradeAccountingAccount', 'ID'), // BT-19
    paymentTerms: terms.map((term) => term.child('Description')?.rawText()).find(Boolean), // BT-20
    notes: (header?.children('IncludedNote') ?? []).flatMap((note) => {
      const text = note.child('Content')?.rawText();
      return text === undefined ? [] : [{ subjectCode: note.textAt('SubjectCode'), text }];
    }), // BG-1
    process: {
      businessProcessType: context?.textAt(
        'BusinessProcessSpecifiedDocumentContextParameter',
        'ID',
      ), // BT-23
      specificationIdentifier:
        context?.textAt('GuidelineSpecifiedDocumentContextParameter', 'ID') ?? '', // BT-24
    },
    precedingInvoices: (settlement?.children('InvoiceReferencedDocument') ?? []).flatMap(
      (reference) => {
        const number = reference.textAt('IssuerAssignedID');
        return number === undefined
          ? []
          : [{ number, issueDate: isoDate(reference.child('FormattedIssueDateTime')) }];
      },
    ), // BG-3
    seller: {
      name: seller?.textAt('Name') ?? '', // BT-27
      tradingName: seller?.textAt('SpecifiedLegalOrganization', 'TradingBusinessName'), // BT-28
      identifiers: partyIds(seller), // BT-29
      legalRegistrationId: identifierOf(seller?.at('SpecifiedLegalOrganization', 'ID')), // BT-30
      vatId: taxRegistration(seller, 'VA'), // BT-31
      taxRegistrationId: taxRegistration(seller, 'FC'), // BT-32
      additionalLegalInfo: seller?.textAt('Description'), // BT-33
      electronicAddress: identifierOf(seller?.at('URIUniversalCommunication', 'URIID')), // BT-34
      address: address(seller?.child('PostalTradeAddress')) ?? { countryCode: '' }, // BG-5
      contact: contact(seller?.child('DefinedTradeContact')), // BG-6
    },
    buyer: {
      name: buyer?.textAt('Name') ?? '', // BT-44
      tradingName: buyer?.textAt('SpecifiedLegalOrganization', 'TradingBusinessName'), // BT-45
      identifier: partyIds(buyer)[0], // BT-46
      legalRegistrationId: identifierOf(buyer?.at('SpecifiedLegalOrganization', 'ID')), // BT-47
      vatId: taxRegistration(buyer, 'VA'), // BT-48
      electronicAddress: identifierOf(buyer?.at('URIUniversalCommunication', 'URIID')), // BT-49
      address: address(buyer?.child('PostalTradeAddress')) ?? { countryCode: '' }, // BG-8
      contact: contact(buyer?.child('DefinedTradeContact')), // BG-9
    },
    payee: payee
      ? {
          name: payee.textAt('Name') ?? '', // BT-59
          identifier: partyIds(payee)[0], // BT-60
          legalRegistrationId: identifierOf(payee.at('SpecifiedLegalOrganization', 'ID')), // BT-61
        }
      : undefined,
    taxRepresentative: taxRepresentative
      ? {
          name: taxRepresentative.textAt('Name') ?? '', // BT-62
          vatId: taxRegistration(taxRepresentative, 'VA') ?? '', // BT-63
          address: address(taxRepresentative.child('PostalTradeAddress')) ?? { countryCode: '' }, // BG-12
        }
      : undefined,
    delivery: group({
      partyName: shipTo?.textAt('Name'), // BT-70
      locationId: partyIds(shipTo)[0], // BT-71
      actualDeliveryDate: isoDate(
        deliveryNode?.at('ActualDeliverySupplyChainEvent', 'OccurrenceDateTime'),
      ), // BT-72
      address: address(shipTo?.child('PostalTradeAddress')), // BG-15
    }),
    invoicingPeriod: period(settlement?.child('BillingSpecifiedPeriod')), // BG-14
    payment, // BG-16
    allowances, // BG-20
    charges, // BG-21
    totals: {
      lineNetTotal: requiredMoney(
        summation?.child('LineTotalAmount'),
        currency,
        'ram:LineTotalAmount',
      ), // BT-106
      allowanceTotal: moneyOf(
        summation?.child('AllowanceTotalAmount'),
        currency,
        'ram:AllowanceTotalAmount',
      ), // BT-107
      chargeTotal: moneyOf(
        summation?.child('ChargeTotalAmount'),
        currency,
        'ram:ChargeTotalAmount',
      ), // BT-108
      totalWithoutVat: requiredMoney(
        summation?.child('TaxBasisTotalAmount'),
        currency,
        'ram:TaxBasisTotalAmount',
      ), // BT-109
      vatTotal: moneyOf(vatTotalNode, currency, 'ram:TaxTotalAmount'), // BT-110
      vatTotalInAccountingCurrency: moneyOf(
        accountingVatTotalNode,
        vatAccountingCurrency ?? currency,
        'ram:TaxTotalAmount',
      ), // BT-111
      totalWithVat: requiredMoney(
        summation?.child('GrandTotalAmount'),
        currency,
        'ram:GrandTotalAmount',
      ), // BT-112
      paidAmount: moneyOf(
        summation?.child('TotalPrepaidAmount'),
        currency,
        'ram:TotalPrepaidAmount',
      ), // BT-113
      roundingAmount: moneyOf(summation?.child('RoundingAmount'), currency, 'ram:RoundingAmount'), // BT-114
      amountDue: requiredMoney(
        summation?.child('DuePayableAmount'),
        currency,
        'ram:DuePayableAmount',
      ), // BT-115
    },
    vatBreakdown, // BG-23
    supportingDocuments, // BG-24
    lines: (transaction?.children('IncludedSupplyChainTradeLineItem') ?? []).map((entry) =>
      line(entry, currency),
    ), // BG-25
  };
  return plain(invoice);
}
