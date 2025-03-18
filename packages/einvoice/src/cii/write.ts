import { Decimal } from '../decimal/decimal';
import type {
  Contact,
  DocumentAllowanceCharge,
  Identifier,
  Invoice,
  InvoiceLine,
  IsoDate,
  LineAllowanceCharge,
  Period,
  PostalAddress,
} from '../model/invoice';
import { formatMoney, type Money } from '../money/money';
import { el, leaf, root, serializeXml, type XmlChild, type XmlElement } from '../xml/xml';

const NAMESPACES = {
  'xmlns:rsm': 'urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100',
  'xmlns:ram': 'urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100',
  'xmlns:qdt': 'urn:un:unece:uncefact:data:standard:QualifiedDataType:100',
  'xmlns:udt': 'urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100',
};

/**
 * BT-8 is expressed with UNTDID 2005 codes in the semantic model and in UBL,
 * but with UNTDID 2475 codes in CII.
 */
export const TAX_POINT_CODE_TO_CII: Readonly<Record<string, string>> = {
  '3': '5', // invoice document issue date
  '35': '29', // actual delivery date
  '432': '72', // paid to date
};

const IBAN_PATTERN = /^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/;

const amount = (
  name: string,
  value: Money | undefined,
  withCurrency = false,
): XmlElement | undefined =>
  value === undefined
    ? undefined
    : leaf(name, formatMoney(value), withCurrency ? { currencyID: value.currency } : undefined);

const decimal = (value: string | undefined): string | undefined =>
  value === undefined ? undefined : Decimal.parse(value).toString();

/** CII dates use format 102 (CCYYMMDD). */
const compactDate = (value: IsoDate | undefined): string | undefined => value?.replace(/-/g, '');

function dateTime(
  name: string,
  value: IsoDate | undefined,
  prefix = 'udt',
): XmlElement | undefined {
  return el(name, [leaf(`${prefix}:DateTimeString`, compactDate(value), { format: '102' })]);
}

/** Identifiers with a scheme are GlobalID, those without are ID; IDs come first in the schema. */
function partyIds(ids: ReadonlyArray<Identifier | undefined>): XmlChild[] {
  const present = ids.filter((id): id is Identifier => id !== undefined);
  return [
    present.filter((id) => !id.schemeId).map((id) => leaf('ram:ID', id.value)),
    present
      .filter((id) => id.schemeId)
      .map((id) => leaf('ram:GlobalID', id.value, { schemeID: id.schemeId })),
  ];
}

function address(value: PostalAddress | undefined): XmlElement | undefined {
  if (value === undefined) {
    return undefined;
  }
  return el('ram:PostalTradeAddress', [
    leaf('ram:PostcodeCode', value.postCode),
    leaf('ram:LineOne', value.line1),
    leaf('ram:LineTwo', value.line2),
    leaf('ram:LineThree', value.line3),
    leaf('ram:CityName', value.city),
    leaf('ram:CountryID', value.countryCode),
    leaf('ram:CountrySubDivisionName', value.countrySubdivision),
  ]);
}

function contact(value: Contact | undefined): XmlElement | undefined {
  return el('ram:DefinedTradeContact', [
    leaf('ram:PersonName', value?.name),
    el('ram:TelephoneUniversalCommunication', [leaf('ram:CompleteNumber', value?.phone)]),
    el('ram:EmailURIUniversalCommunication', [leaf('ram:URIID', value?.email)]),
  ]);
}

function taxRegistration(id: string | undefined, schemeId: string): XmlElement | undefined {
  return el('ram:SpecifiedTaxRegistration', [leaf('ram:ID', id, { schemeID: schemeId })]);
}

function legalOrganization(
  id: Identifier | undefined,
  tradingName: string | undefined,
): XmlElement | undefined {
  return el('ram:SpecifiedLegalOrganization', [
    leaf('ram:ID', id?.value, { schemeID: id?.schemeId }),
    leaf('ram:TradingBusinessName', tradingName),
  ]);
}

function billingPeriod(value: Period | undefined): XmlElement | undefined {
  return el('ram:BillingSpecifiedPeriod', [
    dateTime('ram:StartDateTime', value?.startDate),
    dateTime('ram:EndDateTime', value?.endDate),
  ]);
}

function allowanceCharge(
  entry: LineAllowanceCharge | DocumentAllowanceCharge,
  isCharge: boolean,
): XmlElement | undefined {
  return el('ram:SpecifiedTradeAllowanceCharge', [
    el('ram:ChargeIndicator', [leaf('udt:Indicator', String(isCharge))]),
    leaf('ram:CalculationPercent', decimal(entry.percentage)),
    amount('ram:BasisAmount', entry.baseAmount),
    amount('ram:ActualAmount', entry.amount),
    leaf('ram:ReasonCode', entry.reasonCode),
    leaf('ram:Reason', entry.reason),
    'vatCategory' in entry
      ? el('ram:CategoryTradeTax', [
          leaf('ram:TypeCode', 'VAT'),
          leaf('ram:CategoryCode', entry.vatCategory),
          leaf('ram:RateApplicablePercent', decimal(entry.vatRate)),
        ])
      : undefined,
  ]);
}

function line(value: InvoiceLine): XmlElement | undefined {
  const { item, price } = value;
  const basisQuantity = leaf('ram:BasisQuantity', decimal(price.baseQuantity), {
    unitCode: price.baseQuantity === undefined ? undefined : price.baseQuantityUnitCode,
  }); // BT-149, BT-150
  return el('ram:IncludedSupplyChainTradeLineItem', [
    el('ram:AssociatedDocumentLineDocument', [
      leaf('ram:LineID', value.id), // BT-126
      el('ram:IncludedNote', [leaf('ram:Content', value.note)]), // BT-127
    ]),
    el('ram:SpecifiedTradeProduct', [
      leaf('ram:GlobalID', item.standardItemId?.value, { schemeID: item.standardItemId?.schemeId }), // BT-157
      leaf('ram:SellerAssignedID', item.sellerItemId), // BT-155
      leaf('ram:BuyerAssignedID', item.buyerItemId), // BT-156
      leaf('ram:Name', item.name), // BT-153
      leaf('ram:Description', item.description), // BT-154
      item.attributes.map((attribute) =>
        el('ram:ApplicableProductCharacteristic', [
          leaf('ram:Description', attribute.name), // BT-160
          leaf('ram:Value', attribute.value), // BT-161
        ]),
      ),
      item.classifications.map((classification) =>
        el('ram:DesignatedProductClassification', [
          leaf('ram:ClassCode', classification.value, {
            listID: classification.schemeId,
            listVersionID: classification.schemeVersionId,
          }), // BT-158
        ]),
      ),
      el('ram:OriginTradeCountry', [leaf('ram:ID', item.originCountryCode)]), // BT-159
    ]),
    el('ram:SpecifiedLineTradeAgreement', [
      el('ram:BuyerOrderReferencedDocument', [leaf('ram:LineID', value.orderLineReference)]), // BT-132
      price.grossPrice === undefined
        ? undefined
        : el('ram:GrossPriceProductTradePrice', [
            leaf('ram:ChargeAmount', decimal(price.grossPrice)), // BT-148
            basisQuantity,
            price.discount === undefined
              ? undefined
              : el('ram:AppliedTradeAllowanceCharge', [
                  el('ram:ChargeIndicator', [leaf('udt:Indicator', 'false')]),
                  leaf('ram:ActualAmount', decimal(price.discount)), // BT-147
                ]),
          ]),
      el('ram:NetPriceProductTradePrice', [
        leaf('ram:ChargeAmount', decimal(price.netPrice)), // BT-146
        basisQuantity,
      ]),
    ]),
    el('ram:SpecifiedLineTradeDelivery', [
      leaf('ram:BilledQuantity', decimal(value.quantity), { unitCode: value.unitCode }), // BT-129, BT-130
    ]),
    el('ram:SpecifiedLineTradeSettlement', [
      el('ram:ApplicableTradeTax', [
        leaf('ram:TypeCode', 'VAT'),
        leaf('ram:CategoryCode', value.vat.category), // BT-151
        leaf('ram:RateApplicablePercent', decimal(value.vat.rate)), // BT-152
      ]),
      billingPeriod(value.period), // BG-26
      value.charges.map((entry) => allowanceCharge(entry, true)), // BG-28
      value.allowances.map((entry) => allowanceCharge(entry, false)), // BG-27
      el('ram:SpecifiedTradeSettlementLineMonetarySummation', [
        amount('ram:LineTotalAmount', value.netAmount), // BT-131
      ]),
      value.objectId === undefined
        ? undefined
        : el('ram:AdditionalReferencedDocument', [
            leaf('ram:IssuerAssignedID', value.objectId.value), // BT-128
            leaf('ram:TypeCode', '130'),
            leaf('ram:ReferenceTypeCode', value.objectId.schemeId),
          ]),
      el('ram:ReceivableSpecifiedTradeAccountingAccount', [
        leaf('ram:ID', value.buyerAccountingReference), // BT-133
      ]),
    ]),
  ]);
}

function agreement(invoice: Invoice): XmlElement {
  const { seller, buyer } = invoice;
  const taxRepresentative = invoice.taxRepresentative;
  return el('ram:ApplicableHeaderTradeAgreement', [
    leaf('ram:BuyerReference', invoice.buyerReference), // BT-10
    el('ram:SellerTradeParty', [
      partyIds(seller.identifiers), // BT-29
      leaf('ram:Name', seller.name), // BT-27
      leaf('ram:Description', seller.additionalLegalInfo), // BT-33
      legalOrganization(seller.legalRegistrationId, seller.tradingName), // BT-30, BT-28
      contact(seller.contact), // BG-6
      address(seller.address), // BG-5
      el('ram:URIUniversalCommunication', [
        leaf('ram:URIID', seller.electronicAddress?.value, {
          schemeID: seller.electronicAddress?.schemeId,
        }), // BT-34
      ]),
      taxRegistration(seller.vatId, 'VA'), // BT-31
      taxRegistration(seller.taxRegistrationId, 'FC'), // BT-32
    ]),
    el('ram:BuyerTradeParty', [
      partyIds([buyer.identifier]), // BT-46
      leaf('ram:Name', buyer.name), // BT-44
      legalOrganization(buyer.legalRegistrationId, buyer.tradingName), // BT-47, BT-45
      contact(buyer.contact), // BG-9
      address(buyer.address), // BG-8
      el('ram:URIUniversalCommunication', [
        leaf('ram:URIID', buyer.electronicAddress?.value, {
          schemeID: buyer.electronicAddress?.schemeId,
        }), // BT-49
      ]),
      taxRegistration(buyer.vatId, 'VA'), // BT-48
    ]),
    el('ram:SellerTaxRepresentativeTradeParty', [
      leaf('ram:Name', taxRepresentative?.name), // BT-62
      address(taxRepresentative?.address), // BG-12
      taxRegistration(taxRepresentative?.vatId, 'VA'), // BT-63
    ]),
    el('ram:SellerOrderReferencedDocument', [
      leaf('ram:IssuerAssignedID', invoice.salesOrderReference), // BT-14
    ]),
    el('ram:BuyerOrderReferencedDocument', [
      leaf('ram:IssuerAssignedID', invoice.purchaseOrderReference), // BT-13
    ]),
    el('ram:ContractReferencedDocument', [
      leaf('ram:IssuerAssignedID', invoice.contractReference), // BT-12
    ]),
    invoice.supportingDocuments.map((document) =>
      el('ram:AdditionalReferencedDocument', [
        leaf('ram:IssuerAssignedID', document.reference), // BT-122
        leaf('ram:URIID', document.externalLocation), // BT-124
        leaf('ram:TypeCode', '916'),
        leaf('ram:Name', document.description), // BT-123
        leaf('ram:AttachmentBinaryObject', document.attachment?.contentBase64, {
          mimeCode: document.attachment?.mimeCode,
          filename: document.attachment?.filename,
        }), // BT-125
      ]),
    ),
    invoice.tenderOrLotReference === undefined
      ? undefined
      : el('ram:AdditionalReferencedDocument', [
          leaf('ram:IssuerAssignedID', invoice.tenderOrLotReference), // BT-17
          leaf('ram:TypeCode', '50'),
        ]),
    invoice.invoicedObjectId === undefined
      ? undefined
      : el('ram:AdditionalReferencedDocument', [
          leaf('ram:IssuerAssignedID', invoice.invoicedObjectId.value), // BT-18
          leaf('ram:TypeCode', '130'),
          leaf('ram:ReferenceTypeCode', invoice.invoicedObjectId.schemeId),
        ]),
    invoice.projectReference === undefined
      ? undefined
      : el('ram:SpecifiedProcuringProject', [
          leaf('ram:ID', invoice.projectReference), // BT-11
          // ram:Name is mandatory in the schema and has no Business Term.
          leaf('ram:Name', 'Project reference'),
        ]),
  ]) as XmlElement;
}

function delivery(invoice: Invoice): XmlElement {
  const value = invoice.delivery;
  const content = el('ram:ApplicableHeaderTradeDelivery', [
    el('ram:ShipToTradeParty', [
      partyIds([value?.locationId]), // BT-71
      leaf('ram:Name', value?.partyName), // BT-70
      address(value?.address), // BG-15
    ]),
    el('ram:ActualDeliverySupplyChainEvent', [
      dateTime('ram:OccurrenceDateTime', value?.actualDeliveryDate), // BT-72
    ]),
    el('ram:DespatchAdviceReferencedDocument', [
      leaf('ram:IssuerAssignedID', invoice.despatchAdviceReference), // BT-16
    ]),
    el('ram:ReceivingAdviceReferencedDocument', [
      leaf('ram:IssuerAssignedID', invoice.receivingAdviceReference), // BT-15
    ]),
  ]);
  // The element is mandatory in the schema even when it has no content.
  return content ?? { name: 'ram:ApplicableHeaderTradeDelivery', attributes: {}, children: [] };
}

function paymentMeans(invoice: Invoice): XmlChild[] {
  const { payment } = invoice;
  if (payment === undefined) {
    return [];
  }
  const head = (index: number): XmlChild[] => [
    leaf('ram:TypeCode', payment.meansCode), // BT-81
    leaf('ram:Information', index === 0 ? payment.meansText : undefined), // BT-82, once
  ];
  const card = el('ram:ApplicableTradeSettlementFinancialCard', [
    leaf('ram:ID', payment.card?.primaryAccountNumber), // BT-87
    leaf('ram:CardholderName', payment.card?.holderName), // BT-88
  ]);
  const debtorAccount = el('ram:PayerPartyDebtorFinancialAccount', [
    leaf('ram:IBANID', payment.directDebit?.debitedAccountId), // BT-91
  ]);
  if (payment.creditTransfers.length === 0) {
    return [el('ram:SpecifiedTradeSettlementPaymentMeans', [...head(0), card, debtorAccount])];
  }
  return payment.creditTransfers.map((transfer, index) => {
    const isIban = IBAN_PATTERN.test(transfer.accountId.replace(/\s/g, ''));
    return el('ram:SpecifiedTradeSettlementPaymentMeans', [
      ...head(index),
      index === 0 ? card : undefined,
      index === 0 ? debtorAccount : undefined,
      el('ram:PayeePartyCreditorFinancialAccount', [
        leaf('ram:IBANID', isIban ? transfer.accountId : undefined), // BT-84
        leaf('ram:AccountName', transfer.accountName), // BT-85
        leaf('ram:ProprietaryID', isIban ? undefined : transfer.accountId), // BT-84
      ]),
      el('ram:PayeeSpecifiedCreditorFinancialInstitution', [
        leaf('ram:BICID', transfer.serviceProviderId), // BT-86
      ]),
    ]);
  });
}

function settlement(invoice: Invoice): XmlElement {
  const { totals } = invoice;
  const taxPointCode =
    invoice.taxPointDateCode === undefined
      ? undefined
      : (TAX_POINT_CODE_TO_CII[invoice.taxPointDateCode] ?? invoice.taxPointDateCode);

  return el('ram:ApplicableHeaderTradeSettlement', [
    leaf('ram:CreditorReferenceID', invoice.payment?.directDebit?.creditorId), // BT-90
    leaf('ram:PaymentReference', invoice.payment?.remittanceInformation), // BT-83
    leaf('ram:TaxCurrencyCode', invoice.vatAccountingCurrency), // BT-6
    leaf('ram:InvoiceCurrencyCode', invoice.currency), // BT-5
    el('ram:PayeeTradeParty', [
      partyIds([invoice.payee?.identifier]), // BT-60
      leaf('ram:Name', invoice.payee?.name), // BT-59
      legalOrganization(invoice.payee?.legalRegistrationId, undefined), // BT-61
    ]),
    paymentMeans(invoice), // BG-16
    invoice.vatBreakdown.map((entry, index) =>
      el('ram:ApplicableTradeTax', [
        amount('ram:CalculatedAmount', entry.taxAmount), // BT-117
        leaf('ram:TypeCode', 'VAT'),
        leaf('ram:ExemptionReason', entry.exemptionReason), // BT-120
        amount('ram:BasisAmount', entry.taxableAmount), // BT-116
        leaf('ram:CategoryCode', entry.category), // BT-118
        leaf('ram:ExemptionReasonCode', entry.exemptionReasonCode), // BT-121
        // BT-7 and BT-8 may occur only once in the document (CII-SR-461): first group only.
        el('ram:TaxPointDate', [
          leaf('udt:DateString', index === 0 ? compactDate(invoice.taxPointDate) : undefined, {
            format: '102',
          }), // BT-7
        ]),
        leaf('ram:DueDateTypeCode', index === 0 ? taxPointCode : undefined), // BT-8
        leaf('ram:RateApplicablePercent', decimal(entry.rate)), // BT-119
      ]),
    ),
    billingPeriod(invoice.invoicingPeriod), // BG-14
    invoice.charges.map((entry) => allowanceCharge(entry, true)), // BG-21
    invoice.allowances.map((entry) => allowanceCharge(entry, false)), // BG-20
    el('ram:SpecifiedTradePaymentTerms', [
      leaf('ram:Description', invoice.paymentTerms), // BT-20
      dateTime('ram:DueDateDateTime', invoice.dueDate), // BT-9
      leaf('ram:DirectDebitMandateID', invoice.payment?.directDebit?.mandateReference), // BT-89
    ]),
    el('ram:SpecifiedTradeSettlementHeaderMonetarySummation', [
      amount('ram:LineTotalAmount', totals.lineNetTotal), // BT-106
      amount('ram:ChargeTotalAmount', totals.chargeTotal), // BT-108
      amount('ram:AllowanceTotalAmount', totals.allowanceTotal), // BT-107
      amount('ram:TaxBasisTotalAmount', totals.totalWithoutVat), // BT-109
      amount('ram:TaxTotalAmount', totals.vatTotal, true), // BT-110
      amount('ram:TaxTotalAmount', totals.vatTotalInAccountingCurrency, true), // BT-111
      amount('ram:RoundingAmount', totals.roundingAmount), // BT-114
      amount('ram:GrandTotalAmount', totals.totalWithVat), // BT-112
      amount('ram:TotalPrepaidAmount', totals.paidAmount), // BT-113
      amount('ram:DuePayableAmount', totals.amountDue), // BT-115
    ]),
    // The CII schema allows a single InvoiceReferencedDocument, so only the first BG-3 is written.
    invoice.precedingInvoices.slice(0, 1).map((reference) =>
      el('ram:InvoiceReferencedDocument', [
        leaf('ram:IssuerAssignedID', reference.number), // BT-25
        dateTime('ram:FormattedIssueDateTime', reference.issueDate, 'qdt'), // BT-26
      ]),
    ),
    el('ram:ReceivableSpecifiedTradeAccountingAccount', [
      leaf('ram:ID', invoice.buyerAccountingReference), // BT-19
    ]),
  ]) as XmlElement;
}

/** Serialises the canonical invoice as UN/CEFACT Cross Industry Invoice (D16B). */
export function toCii(invoice: Invoice): string {
  const document = root('rsm:CrossIndustryInvoice', NAMESPACES, [
    el('rsm:ExchangedDocumentContext', [
      el('ram:BusinessProcessSpecifiedDocumentContextParameter', [
        leaf('ram:ID', invoice.process.businessProcessType), // BT-23
      ]),
      el('ram:GuidelineSpecifiedDocumentContextParameter', [
        leaf('ram:ID', invoice.process.specificationIdentifier), // BT-24
      ]),
    ]),
    el('rsm:ExchangedDocument', [
      leaf('ram:ID', invoice.number), // BT-1
      leaf('ram:TypeCode', invoice.typeCode), // BT-3
      dateTime('ram:IssueDateTime', invoice.issueDate), // BT-2
      invoice.notes.map((note) =>
        el('ram:IncludedNote', [
          leaf('ram:Content', note.text), // BT-22
          leaf('ram:SubjectCode', note.subjectCode), // BT-21
        ]),
      ),
    ]),
    el('rsm:SupplyChainTradeTransaction', [
      invoice.lines.map(line), // BG-25
      agreement(invoice),
      delivery(invoice),
      settlement(invoice),
    ]),
  ]);
  return serializeXml(document);
}
