import { Decimal } from '../decimal/decimal';
import type {
  DocumentAllowanceCharge,
  Identifier,
  Invoice,
  InvoiceLine,
  LineAllowanceCharge,
  Period,
  PostalAddress,
  VatBreakdown,
} from '../model/invoice';
import { formatMoney, type Money } from '../money/money';
import { el, leaf, root, serializeXml, type XmlChild, type XmlElement } from '../xml/xml';

const NAMESPACES = {
  cac: 'urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2',
  cbc: 'urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2',
  invoice: 'urn:oasis:names:specification:ubl:schema:xsd:Invoice-2',
  creditNote: 'urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2',
};

/** UNTDID 1001 codes that are written as a UBL CreditNote document instead of an Invoice. */
const CREDIT_NOTE_TYPE_CODES: ReadonlySet<string> = new Set(['381']);

export function isUblCreditNote(typeCode: string): boolean {
  return CREDIT_NOTE_TYPE_CODES.has(typeCode);
}

const amount = (name: string, value: Money | undefined): XmlElement | undefined =>
  value === undefined ? undefined : leaf(name, formatMoney(value), { currencyID: value.currency });

/** Normalises a decimal string from the model; throws on anything that is not a number. */
const decimal = (value: string | undefined): string | undefined =>
  value === undefined ? undefined : Decimal.parse(value).toString();

const identifier = (name: string, id: Identifier | undefined): XmlElement | undefined =>
  id === undefined ? undefined : leaf(name, id.value, { schemeID: id.schemeId });

const taxScheme = (id = 'VAT'): XmlElement | undefined => el('cac:TaxScheme', [leaf('cbc:ID', id)]);

function address(name: string, value: PostalAddress | undefined): XmlElement | undefined {
  if (value === undefined) {
    return undefined;
  }
  return el(name, [
    leaf('cbc:StreetName', value.line1),
    leaf('cbc:AdditionalStreetName', value.line2),
    leaf('cbc:CityName', value.city),
    leaf('cbc:PostalZone', value.postCode),
    leaf('cbc:CountrySubentity', value.countrySubdivision),
    el('cac:AddressLine', [leaf('cbc:Line', value.line3)]),
    el('cac:Country', [leaf('cbc:IdentificationCode', value.countryCode)]),
  ]);
}

function period(value: Period | undefined, descriptionCode?: string): XmlElement | undefined {
  return el('cac:InvoicePeriod', [
    leaf('cbc:StartDate', value?.startDate),
    leaf('cbc:EndDate', value?.endDate),
    leaf('cbc:DescriptionCode', descriptionCode),
  ]);
}

function taxCategory(
  name: string,
  category: string,
  rate: string | undefined,
  exemption?: Pick<VatBreakdown, 'exemptionReason' | 'exemptionReasonCode'>,
): XmlElement | undefined {
  return el(name, [
    leaf('cbc:ID', category),
    leaf('cbc:Percent', decimal(rate)),
    leaf('cbc:TaxExemptionReasonCode', exemption?.exemptionReasonCode),
    leaf('cbc:TaxExemptionReason', exemption?.exemptionReason),
    taxScheme(),
  ]);
}

function allowanceCharge(
  entry: LineAllowanceCharge | DocumentAllowanceCharge,
  isCharge: boolean,
): XmlElement | undefined {
  return el('cac:AllowanceCharge', [
    leaf('cbc:ChargeIndicator', String(isCharge)),
    leaf('cbc:AllowanceChargeReasonCode', entry.reasonCode),
    leaf('cbc:AllowanceChargeReason', entry.reason),
    leaf('cbc:MultiplierFactorNumeric', decimal(entry.percentage)),
    amount('cbc:Amount', entry.amount),
    amount('cbc:BaseAmount', entry.baseAmount),
    'vatCategory' in entry
      ? taxCategory('cac:TaxCategory', entry.vatCategory, entry.vatRate)
      : undefined,
  ]);
}

function sellerParty(invoice: Invoice): XmlElement | undefined {
  const { seller } = invoice;
  const creditorId = invoice.payment?.directDebit?.creditorId;
  return el('cac:AccountingSupplierParty', [
    el('cac:Party', [
      identifier('cbc:EndpointID', seller.electronicAddress), // BT-34
      seller.identifiers.map((id) => el('cac:PartyIdentification', [identifier('cbc:ID', id)])), // BT-29
      // BT-90 is carried as a seller identifier with the scheme "SEPA".
      el('cac:PartyIdentification', [leaf('cbc:ID', creditorId, { schemeID: 'SEPA' })]),
      el('cac:PartyName', [leaf('cbc:Name', seller.tradingName)]), // BT-28
      address('cac:PostalAddress', seller.address), // BG-5
      el('cac:PartyTaxScheme', [
        leaf('cbc:CompanyID', seller.vatId), // BT-31
        seller.vatId === undefined ? undefined : taxScheme(),
      ]),
      el('cac:PartyTaxScheme', [
        leaf('cbc:CompanyID', seller.taxRegistrationId), // BT-32
        seller.taxRegistrationId === undefined ? undefined : taxScheme('FC'),
      ]),
      el('cac:PartyLegalEntity', [
        leaf('cbc:RegistrationName', seller.name), // BT-27
        identifier('cbc:CompanyID', seller.legalRegistrationId), // BT-30
        leaf('cbc:CompanyLegalForm', seller.additionalLegalInfo), // BT-33
      ]),
      el('cac:Contact', [
        leaf('cbc:Name', seller.contact?.name), // BT-41
        leaf('cbc:Telephone', seller.contact?.phone), // BT-42
        leaf('cbc:ElectronicMail', seller.contact?.email), // BT-43
      ]),
    ]),
  ]);
}

function buyerParty(invoice: Invoice): XmlElement | undefined {
  const { buyer } = invoice;
  return el('cac:AccountingCustomerParty', [
    el('cac:Party', [
      identifier('cbc:EndpointID', buyer.electronicAddress), // BT-49
      el('cac:PartyIdentification', [identifier('cbc:ID', buyer.identifier)]), // BT-46
      el('cac:PartyName', [leaf('cbc:Name', buyer.tradingName)]), // BT-45
      address('cac:PostalAddress', buyer.address), // BG-8
      el('cac:PartyTaxScheme', [
        leaf('cbc:CompanyID', buyer.vatId), // BT-48
        buyer.vatId === undefined ? undefined : taxScheme(),
      ]),
      el('cac:PartyLegalEntity', [
        leaf('cbc:RegistrationName', buyer.name), // BT-44
        identifier('cbc:CompanyID', buyer.legalRegistrationId), // BT-47
      ]),
      el('cac:Contact', [
        leaf('cbc:Name', buyer.contact?.name), // BT-56
        leaf('cbc:Telephone', buyer.contact?.phone), // BT-57
        leaf('cbc:ElectronicMail', buyer.contact?.email), // BT-58
      ]),
    ]),
  ]);
}

function paymentMeans(invoice: Invoice, creditNote: boolean): XmlElement[] {
  const { payment } = invoice;
  // A UBL CreditNote has no header DueDate; BT-9 moves into PaymentMeans.
  const dueDate = creditNote ? invoice.dueDate : undefined;
  if (payment === undefined) {
    return [];
  }
  const head = (index: number): XmlChild[] => [
    // BT-82 may occur only once in the document (UBL-SR-46), so it goes on the first group.
    leaf('cbc:PaymentMeansCode', payment.meansCode, {
      name: index === 0 ? payment.meansText : undefined,
    }), // BT-81, BT-82
    leaf('cbc:PaymentDueDate', dueDate),
    leaf('cbc:PaymentID', payment.remittanceInformation), // BT-83
  ];
  const card = el('cac:CardAccount', [
    leaf('cbc:PrimaryAccountNumberID', payment.card?.primaryAccountNumber), // BT-87
    // NetworkID is mandatory in the UBL schema but has no Business Term.
    payment.card === undefined
      ? undefined
      : leaf('cbc:NetworkID', payment.card.networkId ?? 'mapped-from-cii'),
    leaf('cbc:HolderName', payment.card?.holderName), // BT-88
  ]);
  const mandate = el('cac:PaymentMandate', [
    leaf('cbc:ID', payment.directDebit?.mandateReference), // BT-89
    el('cac:PayerFinancialAccount', [leaf('cbc:ID', payment.directDebit?.debitedAccountId)]), // BT-91
  ]);
  const accounts = payment.creditTransfers.map((transfer) =>
    el('cac:PayeeFinancialAccount', [
      leaf('cbc:ID', transfer.accountId), // BT-84
      leaf('cbc:Name', transfer.accountName), // BT-85
      el('cac:FinancialInstitutionBranch', [leaf('cbc:ID', transfer.serviceProviderId)]), // BT-86
    ]),
  );
  // One PaymentMeans per credit transfer account (BG-17 repeats); card and mandate go on the first.
  const groups = accounts.length === 0 ? [undefined] : accounts;
  return groups
    .map((account, index) =>
      el('cac:PaymentMeans', [
        ...head(index),
        index === 0 ? card : undefined,
        account,
        index === 0 ? mandate : undefined,
      ]),
    )
    .filter((element): element is XmlElement => element !== undefined);
}

function taxTotals(invoice: Invoice): XmlChild[] {
  const { totals } = invoice;
  return [
    el('cac:TaxTotal', [
      amount('cbc:TaxAmount', totals.vatTotal), // BT-110
      invoice.vatBreakdown.map((entry) =>
        el('cac:TaxSubtotal', [
          amount('cbc:TaxableAmount', entry.taxableAmount), // BT-116
          amount('cbc:TaxAmount', entry.taxAmount), // BT-117
          taxCategory('cac:TaxCategory', entry.category, entry.rate, entry), // BT-118..BT-121
        ]),
      ),
    ]),
    el('cac:TaxTotal', [amount('cbc:TaxAmount', totals.vatTotalInAccountingCurrency)]), // BT-111
  ];
}

function monetaryTotal(invoice: Invoice): XmlElement | undefined {
  const { totals } = invoice;
  return el('cac:LegalMonetaryTotal', [
    amount('cbc:LineExtensionAmount', totals.lineNetTotal), // BT-106
    amount('cbc:TaxExclusiveAmount', totals.totalWithoutVat), // BT-109
    amount('cbc:TaxInclusiveAmount', totals.totalWithVat), // BT-112
    amount('cbc:AllowanceTotalAmount', totals.allowanceTotal), // BT-107
    amount('cbc:ChargeTotalAmount', totals.chargeTotal), // BT-108
    amount('cbc:PrepaidAmount', totals.paidAmount), // BT-113
    amount('cbc:PayableRoundingAmount', totals.roundingAmount), // BT-114
    amount('cbc:PayableAmount', totals.amountDue), // BT-115
  ]);
}

function line(value: InvoiceLine, currency: string, creditNote: boolean): XmlElement | undefined {
  const { item, price } = value;
  return el(creditNote ? 'cac:CreditNoteLine' : 'cac:InvoiceLine', [
    leaf('cbc:ID', value.id), // BT-126
    leaf('cbc:Note', value.note), // BT-127
    leaf(creditNote ? 'cbc:CreditedQuantity' : 'cbc:InvoicedQuantity', decimal(value.quantity), {
      unitCode: value.unitCode,
    }), // BT-129, BT-130
    amount('cbc:LineExtensionAmount', value.netAmount), // BT-131
    leaf('cbc:AccountingCost', value.buyerAccountingReference), // BT-133
    period(value.period), // BG-26
    el('cac:OrderLineReference', [leaf('cbc:LineID', value.orderLineReference)]), // BT-132
    value.objectId === undefined
      ? undefined
      : el('cac:DocumentReference', [
          identifier('cbc:ID', value.objectId), // BT-128
          leaf('cbc:DocumentTypeCode', '130'),
        ]),
    value.charges.map((entry) => allowanceCharge(entry, true)), // BG-28
    value.allowances.map((entry) => allowanceCharge(entry, false)), // BG-27
    el('cac:Item', [
      leaf('cbc:Description', item.description), // BT-154
      leaf('cbc:Name', item.name), // BT-153
      el('cac:BuyersItemIdentification', [leaf('cbc:ID', item.buyerItemId)]), // BT-156
      el('cac:SellersItemIdentification', [leaf('cbc:ID', item.sellerItemId)]), // BT-155
      el('cac:StandardItemIdentification', [identifier('cbc:ID', item.standardItemId)]), // BT-157
      el('cac:OriginCountry', [leaf('cbc:IdentificationCode', item.originCountryCode)]), // BT-159
      item.classifications.map((classification) =>
        el('cac:CommodityClassification', [
          leaf('cbc:ItemClassificationCode', classification.value, {
            listID: classification.schemeId,
            listVersionID: classification.schemeVersionId,
          }), // BT-158
        ]),
      ),
      taxCategory('cac:ClassifiedTaxCategory', value.vat.category, value.vat.rate), // BG-30
      item.attributes.map((attribute) =>
        el('cac:AdditionalItemProperty', [
          leaf('cbc:Name', attribute.name), // BT-160
          leaf('cbc:Value', attribute.value), // BT-161
        ]),
      ),
    ]),
    el('cac:Price', [
      leaf('cbc:PriceAmount', decimal(price.netPrice), { currencyID: currency }), // BT-146
      leaf('cbc:BaseQuantity', decimal(price.baseQuantity), {
        unitCode: price.baseQuantity === undefined ? undefined : price.baseQuantityUnitCode,
      }), // BT-149, BT-150
      price.grossPrice === undefined
        ? undefined
        : el('cac:AllowanceCharge', [
            leaf('cbc:ChargeIndicator', 'false'),
            leaf('cbc:Amount', decimal(price.discount ?? '0'), { currencyID: currency }), // BT-147
            leaf('cbc:BaseAmount', decimal(price.grossPrice), { currencyID: currency }), // BT-148
          ]),
    ]),
  ]);
}

/** Serialises the canonical invoice as UBL 2.1 (Invoice, or CreditNote for type code 381). */
export function toUbl(invoice: Invoice): string {
  const creditNote = isUblCreditNote(invoice.typeCode);

  const notes = invoice.notes.map((note) =>
    // BT-21 has no element of its own in UBL; it prefixes the note text as "#CODE#".
    leaf('cbc:Note', note.subjectCode ? `#${note.subjectCode}#${note.text}` : note.text),
  );
  const orderReference =
    invoice.purchaseOrderReference === undefined && invoice.salesOrderReference === undefined
      ? undefined
      : el('cac:OrderReference', [
          // cbc:ID is mandatory in the schema; "NA" stands in when only BT-14 is known.
          leaf('cbc:ID', invoice.purchaseOrderReference ?? 'NA'), // BT-13
          leaf('cbc:SalesOrderID', invoice.salesOrderReference), // BT-14
        ]);
  const billingReferences = invoice.precedingInvoices.map((reference) =>
    el('cac:BillingReference', [
      el('cac:InvoiceDocumentReference', [
        leaf('cbc:ID', reference.number), // BT-25
        leaf('cbc:IssueDate', reference.issueDate), // BT-26
      ]),
    ]),
  );
  const despatch = el('cac:DespatchDocumentReference', [
    leaf('cbc:ID', invoice.despatchAdviceReference), // BT-16
  ]);
  const receipt = el('cac:ReceiptDocumentReference', [
    leaf('cbc:ID', invoice.receivingAdviceReference), // BT-15
  ]);
  const originator = el('cac:OriginatorDocumentReference', [
    leaf('cbc:ID', invoice.tenderOrLotReference), // BT-17
  ]);
  const contract = el('cac:ContractDocumentReference', [
    leaf('cbc:ID', invoice.contractReference), // BT-12
  ]);
  const additionalDocuments: XmlChild[] = [
    invoice.supportingDocuments.map((document) =>
      el('cac:AdditionalDocumentReference', [
        leaf('cbc:ID', document.reference), // BT-122
        leaf('cbc:DocumentDescription', document.description), // BT-123
        el('cac:Attachment', [
          leaf('cbc:EmbeddedDocumentBinaryObject', document.attachment?.contentBase64, {
            mimeCode: document.attachment?.mimeCode,
            filename: document.attachment?.filename,
          }), // BT-125
          el('cac:ExternalReference', [leaf('cbc:URI', document.externalLocation)]), // BT-124
        ]),
      ]),
    ),
    invoice.invoicedObjectId === undefined
      ? undefined
      : el('cac:AdditionalDocumentReference', [
          identifier('cbc:ID', invoice.invoicedObjectId), // BT-18
          leaf('cbc:DocumentTypeCode', '130'),
        ]),
    // A CreditNote has no ProjectReference element; BT-11 becomes a reference with type code 50.
    creditNote && invoice.projectReference !== undefined
      ? el('cac:AdditionalDocumentReference', [
          leaf('cbc:ID', invoice.projectReference),
          leaf('cbc:DocumentTypeCode', '50'),
        ])
      : undefined,
  ];
  const project = creditNote
    ? undefined
    : el('cac:ProjectReference', [leaf('cbc:ID', invoice.projectReference)]); // BT-11

  const header: XmlChild[] = creditNote
    ? [
        leaf('cbc:IssueDate', invoice.issueDate), // BT-2
        leaf('cbc:TaxPointDate', invoice.taxPointDate), // BT-7
        leaf('cbc:CreditNoteTypeCode', invoice.typeCode), // BT-3
        notes,
      ]
    : [
        leaf('cbc:IssueDate', invoice.issueDate), // BT-2
        leaf('cbc:DueDate', invoice.dueDate), // BT-9
        leaf('cbc:InvoiceTypeCode', invoice.typeCode), // BT-3
        notes,
        leaf('cbc:TaxPointDate', invoice.taxPointDate), // BT-7
      ];
  const references: XmlChild[] = creditNote
    ? [
        orderReference,
        billingReferences,
        despatch,
        receipt,
        contract,
        additionalDocuments,
        originator,
      ]
    : [
        orderReference,
        billingReferences,
        despatch,
        receipt,
        originator,
        contract,
        additionalDocuments,
        project,
      ];

  const document = root(
    creditNote ? 'CreditNote' : 'Invoice',
    {
      xmlns: creditNote ? NAMESPACES.creditNote : NAMESPACES.invoice,
      'xmlns:cac': NAMESPACES.cac,
      'xmlns:cbc': NAMESPACES.cbc,
    },
    [
      leaf('cbc:CustomizationID', invoice.process.specificationIdentifier), // BT-24
      leaf('cbc:ProfileID', invoice.process.businessProcessType), // BT-23
      leaf('cbc:ID', invoice.number), // BT-1
      header,
      leaf('cbc:DocumentCurrencyCode', invoice.currency), // BT-5
      leaf('cbc:TaxCurrencyCode', invoice.vatAccountingCurrency), // BT-6
      leaf('cbc:AccountingCost', invoice.buyerAccountingReference), // BT-19
      leaf('cbc:BuyerReference', invoice.buyerReference), // BT-10
      period(invoice.invoicingPeriod, invoice.taxPointDateCode), // BG-14, BT-8
      references,
      sellerParty(invoice), // BG-4
      buyerParty(invoice), // BG-7
      el('cac:PayeeParty', [
        el('cac:PartyIdentification', [identifier('cbc:ID', invoice.payee?.identifier)]), // BT-60
        el('cac:PartyName', [leaf('cbc:Name', invoice.payee?.name)]), // BT-59
        el('cac:PartyLegalEntity', [
          identifier('cbc:CompanyID', invoice.payee?.legalRegistrationId), // BT-61
        ]),
      ]),
      el('cac:TaxRepresentativeParty', [
        el('cac:PartyName', [leaf('cbc:Name', invoice.taxRepresentative?.name)]), // BT-62
        address('cac:PostalAddress', invoice.taxRepresentative?.address), // BG-12
        el('cac:PartyTaxScheme', [
          leaf('cbc:CompanyID', invoice.taxRepresentative?.vatId), // BT-63
          invoice.taxRepresentative === undefined ? undefined : taxScheme(),
        ]),
      ]),
      el('cac:Delivery', [
        leaf('cbc:ActualDeliveryDate', invoice.delivery?.actualDeliveryDate), // BT-72
        el('cac:DeliveryLocation', [
          identifier('cbc:ID', invoice.delivery?.locationId), // BT-71
          address('cac:Address', invoice.delivery?.address), // BG-15
        ]),
        el('cac:DeliveryParty', [
          el('cac:PartyName', [leaf('cbc:Name', invoice.delivery?.partyName)]), // BT-70
        ]),
      ]),
      paymentMeans(invoice, creditNote), // BG-16
      el('cac:PaymentTerms', [leaf('cbc:Note', invoice.paymentTerms)]), // BT-20
      invoice.charges.map((entry) => allowanceCharge(entry, true)), // BG-21
      invoice.allowances.map((entry) => allowanceCharge(entry, false)), // BG-20
      taxTotals(invoice), // BG-23
      monetaryTotal(invoice), // BG-22
      invoice.lines.map((entry) => line(entry, invoice.currency, creditNote)), // BG-25
    ],
  );
  return serializeXml(document);
}
