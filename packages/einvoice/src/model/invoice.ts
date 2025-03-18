import type { CurrencyCode, Money } from '../money/money';

/**
 * Canonical invoice model mirroring the EN 16931-1 semantic model.
 *
 * Every field names its Business Term (BT) or Business Group (BG). The model is
 * plain JSON-serialisable data: amounts are integer minor units (`Money`),
 * other numbers are decimal strings, dates are ISO strings. See docs/bt-mapping.md.
 */

/** Calendar date as `YYYY-MM-DD`. */
export type IsoDate = string;

/** Decimal number in plain notation ("8", "95.50", "-1.5"). Never a JS float. */
export type DecimalString = string;

/** UNTDID 1001 subset allowed by EN 16931; 380 = commercial invoice, 381 = credit note. */
export type InvoiceTypeCode = string;

/** UNCL 5305 subset used by EN 16931 for VAT (BT-95, BT-102, BT-118, BT-151). */
export const VAT_CATEGORY_CODES = ['S', 'Z', 'E', 'AE', 'K', 'G', 'O', 'L', 'M'] as const;
export type VatCategoryCode = (typeof VAT_CATEGORY_CODES)[number];

/** BT-24 value for XRechnung 3.0 (CIUS), as matched by the KoSIT validator scenarios. */
export const XRECHNUNG_SPECIFICATION_ID =
  'urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0';

/** BT-23 value used by the official XRechnung test suite. */
export const PEPPOL_BILLING_PROCESS_ID = 'urn:fdc:peppol.eu:2017:poacc:billing:01:1.0';

/** An identifier with its optional identification scheme. */
export interface Identifier {
  value: string;
  schemeId?: string;
}

/** BG-1 */
export interface InvoiceNote {
  subjectCode?: string; // BT-21
  text: string; // BT-22
}

/** BG-2 */
export interface ProcessControl {
  businessProcessType?: string; // BT-23
  specificationIdentifier: string; // BT-24
}

/** BG-3 */
export interface PrecedingInvoiceReference {
  number: string; // BT-25
  issueDate?: IsoDate; // BT-26
}

/** BG-5 / BG-8 / BG-12 / BG-15 */
export interface PostalAddress {
  line1?: string; // BT-35 / BT-50 / BT-64 / BT-75
  line2?: string; // BT-36 / BT-51 / BT-65 / BT-76
  line3?: string; // BT-162 / BT-163 / BT-164 / BT-165
  city?: string; // BT-37 / BT-52 / BT-66 / BT-77
  postCode?: string; // BT-38 / BT-53 / BT-67 / BT-78
  countrySubdivision?: string; // BT-39 / BT-54 / BT-68 / BT-79
  countryCode: string; // BT-40 / BT-55 / BT-69 / BT-80
}

/** BG-6 / BG-9 */
export interface Contact {
  name?: string; // BT-41 / BT-56
  phone?: string; // BT-42 / BT-57
  email?: string; // BT-43 / BT-58
}

/** BG-4 */
export interface Seller {
  name: string; // BT-27
  tradingName?: string; // BT-28
  identifiers: Identifier[]; // BT-29
  legalRegistrationId?: Identifier; // BT-30
  vatId?: string; // BT-31
  taxRegistrationId?: string; // BT-32
  additionalLegalInfo?: string; // BT-33
  electronicAddress?: Identifier; // BT-34
  address: PostalAddress; // BG-5
  contact?: Contact; // BG-6
}

/** BG-7 */
export interface Buyer {
  name: string; // BT-44
  tradingName?: string; // BT-45
  identifier?: Identifier; // BT-46
  legalRegistrationId?: Identifier; // BT-47
  vatId?: string; // BT-48
  electronicAddress?: Identifier; // BT-49
  address: PostalAddress; // BG-8
  contact?: Contact; // BG-9
}

/** BG-10 */
export interface Payee {
  name: string; // BT-59
  identifier?: Identifier; // BT-60
  legalRegistrationId?: Identifier; // BT-61
}

/** BG-11 */
export interface TaxRepresentative {
  name: string; // BT-62
  vatId: string; // BT-63
  address: PostalAddress; // BG-12
}

/** BG-14 / BG-26 */
export interface Period {
  startDate?: IsoDate; // BT-73 / BT-134
  endDate?: IsoDate; // BT-74 / BT-135
}

/** BG-13 */
export interface Delivery {
  partyName?: string; // BT-70
  locationId?: Identifier; // BT-71
  actualDeliveryDate?: IsoDate; // BT-72
  address?: PostalAddress; // BG-15
}

/** BG-17 */
export interface CreditTransfer {
  accountId: string; // BT-84 (IBAN or other account identifier)
  accountName?: string; // BT-85
  serviceProviderId?: string; // BT-86 (BIC)
}

/** BG-18 */
export interface PaymentCard {
  primaryAccountNumber: string; // BT-87
  holderName?: string; // BT-88
  /** UBL only: cbc:NetworkID is mandatory in the schema but is not a Business Term. */
  networkId?: string;
}

/** BG-19 */
export interface DirectDebit {
  mandateReference?: string; // BT-89
  creditorId?: string; // BT-90
  debitedAccountId?: string; // BT-91
}

/** BG-16 */
export interface PaymentInstructions {
  meansCode: string; // BT-81 (UNTDID 4461)
  meansText?: string; // BT-82
  remittanceInformation?: string; // BT-83
  creditTransfers: CreditTransfer[]; // BG-17
  card?: PaymentCard; // BG-18
  directDebit?: DirectDebit; // BG-19
}

/** BG-20 (allowance) / BG-21 (charge) */
export interface DocumentAllowanceCharge {
  amount: Money; // BT-92 / BT-99
  baseAmount?: Money; // BT-93 / BT-100
  percentage?: DecimalString; // BT-94 / BT-101
  vatCategory: VatCategoryCode; // BT-95 / BT-102
  vatRate?: DecimalString; // BT-96 / BT-103
  reason?: string; // BT-97 / BT-104
  reasonCode?: string; // BT-98 / BT-105
}

/** BG-22 */
export interface DocumentTotals {
  lineNetTotal: Money; // BT-106
  allowanceTotal?: Money; // BT-107
  chargeTotal?: Money; // BT-108
  totalWithoutVat: Money; // BT-109
  vatTotal?: Money; // BT-110
  vatTotalInAccountingCurrency?: Money; // BT-111
  totalWithVat: Money; // BT-112
  paidAmount?: Money; // BT-113
  roundingAmount?: Money; // BT-114
  amountDue: Money; // BT-115
}

/** BG-23 */
export interface VatBreakdown {
  taxableAmount: Money; // BT-116
  taxAmount: Money; // BT-117
  category: VatCategoryCode; // BT-118
  rate?: DecimalString; // BT-119
  exemptionReason?: string; // BT-120
  exemptionReasonCode?: string; // BT-121
}

/** BG-24 */
export interface SupportingDocument {
  reference: string; // BT-122
  description?: string; // BT-123
  externalLocation?: string; // BT-124
  attachment?: {
    contentBase64: string; // BT-125
    mimeCode: string; // BT-125 mime code
    filename: string; // BT-125 filename
  };
}

/** BG-27 (allowance) / BG-28 (charge) */
export interface LineAllowanceCharge {
  amount: Money; // BT-136 / BT-141
  baseAmount?: Money; // BT-137 / BT-142
  percentage?: DecimalString; // BT-138 / BT-143
  reason?: string; // BT-139 / BT-144
  reasonCode?: string; // BT-140 / BT-145
}

/** BG-29 */
export interface PriceDetails {
  netPrice: DecimalString; // BT-146 (may have more than two decimals)
  discount?: DecimalString; // BT-147
  grossPrice?: DecimalString; // BT-148
  baseQuantity?: DecimalString; // BT-149
  baseQuantityUnitCode?: string; // BT-150
}

/** BG-30 */
export interface LineVat {
  category: VatCategoryCode; // BT-151
  rate?: DecimalString; // BT-152
}

/** BG-32 */
export interface ItemAttribute {
  name: string; // BT-160
  value: string; // BT-161
}

/** BG-31 */
export interface Item {
  name: string; // BT-153
  description?: string; // BT-154
  sellerItemId?: string; // BT-155
  buyerItemId?: string; // BT-156
  standardItemId?: Identifier; // BT-157
  classifications: Array<Identifier & { schemeVersionId?: string }>; // BT-158
  originCountryCode?: string; // BT-159
  attributes: ItemAttribute[]; // BG-32
}

/** BG-25 */
export interface InvoiceLine {
  id: string; // BT-126
  note?: string; // BT-127
  objectId?: Identifier; // BT-128
  quantity: DecimalString; // BT-129
  unitCode: string; // BT-130 (UN/ECE Rec. 20 / 21)
  netAmount: Money; // BT-131
  orderLineReference?: string; // BT-132
  buyerAccountingReference?: string; // BT-133
  period?: Period; // BG-26
  allowances: LineAllowanceCharge[]; // BG-27
  charges: LineAllowanceCharge[]; // BG-28
  price: PriceDetails; // BG-29
  vat: LineVat; // BG-30
  item: Item; // BG-31
}

export interface Invoice {
  number: string; // BT-1
  issueDate: IsoDate; // BT-2
  typeCode: InvoiceTypeCode; // BT-3
  currency: CurrencyCode; // BT-5
  vatAccountingCurrency?: CurrencyCode; // BT-6
  taxPointDate?: IsoDate; // BT-7
  taxPointDateCode?: string; // BT-8
  dueDate?: IsoDate; // BT-9
  buyerReference?: string; // BT-10
  projectReference?: string; // BT-11
  contractReference?: string; // BT-12
  purchaseOrderReference?: string; // BT-13
  salesOrderReference?: string; // BT-14
  receivingAdviceReference?: string; // BT-15
  despatchAdviceReference?: string; // BT-16
  tenderOrLotReference?: string; // BT-17
  invoicedObjectId?: Identifier; // BT-18
  buyerAccountingReference?: string; // BT-19
  paymentTerms?: string; // BT-20
  notes: InvoiceNote[]; // BG-1
  process: ProcessControl; // BG-2
  precedingInvoices: PrecedingInvoiceReference[]; // BG-3
  seller: Seller; // BG-4
  buyer: Buyer; // BG-7
  payee?: Payee; // BG-10
  taxRepresentative?: TaxRepresentative; // BG-11
  delivery?: Delivery; // BG-13
  invoicingPeriod?: Period; // BG-14
  payment?: PaymentInstructions; // BG-16
  allowances: DocumentAllowanceCharge[]; // BG-20
  charges: DocumentAllowanceCharge[]; // BG-21
  totals: DocumentTotals; // BG-22
  vatBreakdown: VatBreakdown[]; // BG-23
  supportingDocuments: SupportingDocument[]; // BG-24
  lines: InvoiceLine[]; // BG-25
}

/** A line before its net amount (BT-131) has been calculated. */
export type InvoiceLineDraft = Omit<InvoiceLine, 'netAmount'>;

/** BT-120 / BT-121 for one VAT category, supplied by the issuer. */
export interface VatExemption {
  reason?: string; // BT-120
  reasonCode?: string; // BT-121
}

/**
 * What an issuer provides. Everything in BG-22 and BG-23 that follows from the
 * lines is calculated; only the inputs that cannot be derived are given here.
 */
export interface InvoiceDraft extends Omit<Invoice, 'lines' | 'totals' | 'vatBreakdown'> {
  lines: InvoiceLineDraft[];
  vatExemptions?: Partial<Record<VatCategoryCode, VatExemption>>;
  paidAmount?: Money; // BT-113
  roundingAmount?: Money; // BT-114
  vatTotalInAccountingCurrency?: Money; // BT-111 (needs an exchange rate, so it is an input)
}
