# EN 16931 Business Term mapping

BT/BG ID → canonical model field (`packages/einvoice/src/model/invoice.ts`) → UBL 2.1 XPath → UN/CEFACT CII XPath.

> **Verification status.** Writers (`toUbl`, `toCii`) and readers (`fromUbl`, `fromCii`) implement
> every row below, checked against the official KoSIT validator 1.6.3 with the XRechnung 3.0.2
> configuration (`npm run test:kosit`):
>
> - every fixture in `packages/einvoice/src/testing/fixtures.ts` (one per tax case, plus one that sets
>   every field) is accepted as UBL and as CII;
> - all 81 core instances of the official XRechnung test suite 2026-08-31 are read, written back in
>   the same syntax, accepted again, and compared value by value with the original.
>
> **Known limits**
>
> - XRechnung *extension* content is not modelled: sub invoice lines (4 UBL instances) and third
>   party payments (1 UBL instance) are dropped on reading. The round-trip test lists these files.
> - CII allows one preceding invoice reference (BG-3); `toCii` writes the first.
> - A UBL CreditNote has no header due date (BT-9 moves into `cac:PaymentMeans/cbc:PaymentDueDate`,
>   which needs payment instructions to exist) and no `cac:ProjectReference` (BT-11 becomes an
>   additional document reference with type code 50).
> - Written, not preserved verbatim: the UBL tax scheme id of BT-32 is always `FC`; a CII contact
>   given as `DepartmentName` is written as `PersonName`; an account id in IBAN format is written
>   as `IBANID`; CII seller identifiers are ordered `ram:ID` before `ram:GlobalID`.
> - BT-107, BT-108, BT-110, BT-113 and BT-114 are optional and are written only when present.

## Abbreviations

UBL paths are relative to `/Invoice` (or `/CreditNote`, where `InvoiceLine` becomes `CreditNoteLine`,
`InvoicedQuantity` becomes `CreditedQuantity`, `InvoiceTypeCode` becomes `CreditNoteTypeCode`).

CII paths are relative to `/rsm:CrossIndustryInvoice`, with:

| Short | Full path |
|---|---|
| `DOC` | `rsm:ExchangedDocument` |
| `CTX` | `rsm:ExchangedDocumentContext` |
| `AGR` | `rsm:SupplyChainTradeTransaction/ram:ApplicableHeaderTradeAgreement` |
| `DEL` | `rsm:SupplyChainTradeTransaction/ram:ApplicableHeaderTradeDelivery` |
| `SET` | `rsm:SupplyChainTradeTransaction/ram:ApplicableHeaderTradeSettlement` |
| `LINE` | `rsm:SupplyChainTradeTransaction/ram:IncludedSupplyChainTradeLineItem` |
| `ASP` | `cac:AccountingSupplierParty/cac:Party` (UBL) |
| `ACP` | `cac:AccountingCustomerParty/cac:Party` (UBL) |

## Document level

| ID | Term | Model field | UBL | CII |
|---|---|---|---|---|
| BT-1 | Invoice number | `number` | `cbc:ID` | `DOC/ram:ID` |
| BT-2 | Issue date | `issueDate` | `cbc:IssueDate` | `DOC/ram:IssueDateTime/udt:DateTimeString` |
| BT-3 | Invoice type code | `typeCode` | `cbc:InvoiceTypeCode` | `DOC/ram:TypeCode` |
| BT-5 | Invoice currency code | `currency` | `cbc:DocumentCurrencyCode` | `SET/ram:InvoiceCurrencyCode` |
| BT-6 | VAT accounting currency code | `vatAccountingCurrency` | `cbc:TaxCurrencyCode` | `SET/ram:TaxCurrencyCode` |
| BT-7 | VAT point date | `taxPointDate` | `cbc:TaxPointDate` | `SET/ram:ApplicableTradeTax/ram:TaxPointDate/udt:DateString` |
| BT-8 | VAT point date code | `taxPointDateCode` | `cac:InvoicePeriod/cbc:DescriptionCode` | `SET/ram:ApplicableTradeTax/ram:DueDateTypeCode` |
| BT-9 | Payment due date | `dueDate` | `cbc:DueDate` | `SET/ram:SpecifiedTradePaymentTerms/ram:DueDateDateTime/udt:DateTimeString` |
| BT-10 | Buyer reference | `buyerReference` | `cbc:BuyerReference` | `AGR/ram:BuyerReference` |
| BT-11 | Project reference | `projectReference` | `cac:ProjectReference/cbc:ID` | `AGR/ram:SpecifiedProcuringProject/ram:ID` |
| BT-12 | Contract reference | `contractReference` | `cac:ContractDocumentReference/cbc:ID` | `AGR/ram:ContractReferencedDocument/ram:IssuerAssignedID` |
| BT-13 | Purchase order reference | `purchaseOrderReference` | `cac:OrderReference/cbc:ID` | `AGR/ram:BuyerOrderReferencedDocument/ram:IssuerAssignedID` |
| BT-14 | Sales order reference | `salesOrderReference` | `cac:OrderReference/cbc:SalesOrderID` | `AGR/ram:SellerOrderReferencedDocument/ram:IssuerAssignedID` |
| BT-15 | Receiving advice reference | `receivingAdviceReference` | `cac:ReceiptDocumentReference/cbc:ID` | `DEL/ram:ReceivingAdviceReferencedDocument/ram:IssuerAssignedID` |
| BT-16 | Despatch advice reference | `despatchAdviceReference` | `cac:DespatchDocumentReference/cbc:ID` | `DEL/ram:DespatchAdviceReferencedDocument/ram:IssuerAssignedID` |
| BT-17 | Tender or lot reference | `tenderOrLotReference` | `cac:OriginatorDocumentReference/cbc:ID` | `AGR/ram:AdditionalReferencedDocument[ram:TypeCode='50']/ram:IssuerAssignedID` |
| BT-18 | Invoiced object identifier | `invoicedObjectId` | `cac:AdditionalDocumentReference[cbc:DocumentTypeCode='130']/cbc:ID` (`@schemeID`) | `AGR/ram:AdditionalReferencedDocument[ram:TypeCode='130']/ram:IssuerAssignedID` (`ram:ReferenceTypeCode`) |
| BT-19 | Buyer accounting reference | `buyerAccountingReference` | `cbc:AccountingCost` | `SET/ram:ReceivableSpecifiedTradeAccountingAccount/ram:ID` |
| BT-20 | Payment terms | `paymentTerms` | `cac:PaymentTerms/cbc:Note` | `SET/ram:SpecifiedTradePaymentTerms/ram:Description` |
| BG-1 | Invoice note | `notes[]` | `cbc:Note` | `DOC/ram:IncludedNote` |
| BT-21 | Note subject code | `notes[].subjectCode` | (prefix inside `cbc:Note`) | `DOC/ram:IncludedNote/ram:SubjectCode` |
| BT-22 | Note | `notes[].text` | `cbc:Note` | `DOC/ram:IncludedNote/ram:Content` |
| BG-2 | Process control | `process` | | |
| BT-23 | Business process type | `process.businessProcessType` | `cbc:ProfileID` | `CTX/ram:BusinessProcessSpecifiedDocumentContextParameter/ram:ID` |
| BT-24 | Specification identifier | `process.specificationIdentifier` | `cbc:CustomizationID` | `CTX/ram:GuidelineSpecifiedDocumentContextParameter/ram:ID` |
| BG-3 | Preceding invoice reference | `precedingInvoices[]` | `cac:BillingReference/cac:InvoiceDocumentReference` | `SET/ram:InvoiceReferencedDocument` |
| BT-25 | Preceding invoice number | `precedingInvoices[].number` | `…/cbc:ID` | `…/ram:IssuerAssignedID` |
| BT-26 | Preceding invoice issue date | `precedingInvoices[].issueDate` | `…/cbc:IssueDate` | `…/ram:FormattedIssueDateTime/qdt:DateTimeString` |

## Seller (BG-4 to BG-6)

| ID | Term | Model field | UBL | CII (`AGR/ram:SellerTradeParty/…`) |
|---|---|---|---|---|
| BT-27 | Seller name | `seller.name` | `ASP/cac:PartyLegalEntity/cbc:RegistrationName` | `ram:Name` |
| BT-28 | Seller trading name | `seller.tradingName` | `ASP/cac:PartyName/cbc:Name` | `ram:SpecifiedLegalOrganization/ram:TradingBusinessName` |
| BT-29 | Seller identifier | `seller.identifiers[]` | `ASP/cac:PartyIdentification/cbc:ID` | `ram:ID` or `ram:GlobalID` (`@schemeID`) |
| BT-30 | Seller legal registration identifier | `seller.legalRegistrationId` | `ASP/cac:PartyLegalEntity/cbc:CompanyID` | `ram:SpecifiedLegalOrganization/ram:ID` |
| BT-31 | Seller VAT identifier | `seller.vatId` | `ASP/cac:PartyTaxScheme[cac:TaxScheme/cbc:ID='VAT']/cbc:CompanyID` | `ram:SpecifiedTaxRegistration/ram:ID[@schemeID='VA']` |
| BT-32 | Seller tax registration identifier | `seller.taxRegistrationId` | `ASP/cac:PartyTaxScheme[cac:TaxScheme/cbc:ID!='VAT']/cbc:CompanyID` | `ram:SpecifiedTaxRegistration/ram:ID[@schemeID='FC']` |
| BT-33 | Seller additional legal information | `seller.additionalLegalInfo` | `ASP/cac:PartyLegalEntity/cbc:CompanyLegalForm` | `ram:Description` |
| BT-34 | Seller electronic address | `seller.electronicAddress` | `ASP/cbc:EndpointID` (`@schemeID`) | `ram:URIUniversalCommunication/ram:URIID` (`@schemeID`) |
| BT-35 | Seller address line 1 | `seller.address.line1` | `ASP/cac:PostalAddress/cbc:StreetName` | `ram:PostalTradeAddress/ram:LineOne` |
| BT-36 | Seller address line 2 | `seller.address.line2` | `…/cbc:AdditionalStreetName` | `…/ram:LineTwo` |
| BT-162 | Seller address line 3 | `seller.address.line3` | `…/cac:AddressLine/cbc:Line` | `…/ram:LineThree` |
| BT-37 | Seller city | `seller.address.city` | `…/cbc:CityName` | `…/ram:CityName` |
| BT-38 | Seller post code | `seller.address.postCode` | `…/cbc:PostalZone` | `…/ram:PostcodeCode` |
| BT-39 | Seller country subdivision | `seller.address.countrySubdivision` | `…/cbc:CountrySubentity` | `…/ram:CountrySubDivisionName` |
| BT-40 | Seller country code | `seller.address.countryCode` | `…/cac:Country/cbc:IdentificationCode` | `…/ram:CountryID` |
| BT-41 | Seller contact point | `seller.contact.name` | `ASP/cac:Contact/cbc:Name` | `ram:DefinedTradeContact/ram:PersonName` (or `ram:DepartmentName`) |
| BT-42 | Seller contact telephone | `seller.contact.phone` | `ASP/cac:Contact/cbc:Telephone` | `ram:DefinedTradeContact/ram:TelephoneUniversalCommunication/ram:CompleteNumber` |
| BT-43 | Seller contact email | `seller.contact.email` | `ASP/cac:Contact/cbc:ElectronicMail` | `ram:DefinedTradeContact/ram:EmailURIUniversalCommunication/ram:URIID` |

## Buyer (BG-7 to BG-9)

| ID | Term | Model field | UBL | CII (`AGR/ram:BuyerTradeParty/…`) |
|---|---|---|---|---|
| BT-44 | Buyer name | `buyer.name` | `ACP/cac:PartyLegalEntity/cbc:RegistrationName` | `ram:Name` |
| BT-45 | Buyer trading name | `buyer.tradingName` | `ACP/cac:PartyName/cbc:Name` | `ram:SpecifiedLegalOrganization/ram:TradingBusinessName` |
| BT-46 | Buyer identifier | `buyer.identifier` | `ACP/cac:PartyIdentification/cbc:ID` | `ram:ID` or `ram:GlobalID` |
| BT-47 | Buyer legal registration identifier | `buyer.legalRegistrationId` | `ACP/cac:PartyLegalEntity/cbc:CompanyID` | `ram:SpecifiedLegalOrganization/ram:ID` |
| BT-48 | Buyer VAT identifier | `buyer.vatId` | `ACP/cac:PartyTaxScheme/cbc:CompanyID` | `ram:SpecifiedTaxRegistration/ram:ID[@schemeID='VA']` |
| BT-49 | Buyer electronic address | `buyer.electronicAddress` | `ACP/cbc:EndpointID` | `ram:URIUniversalCommunication/ram:URIID` |
| BT-50 | Buyer address line 1 | `buyer.address.line1` | `ACP/cac:PostalAddress/cbc:StreetName` | `ram:PostalTradeAddress/ram:LineOne` |
| BT-51 | Buyer address line 2 | `buyer.address.line2` | `…/cbc:AdditionalStreetName` | `…/ram:LineTwo` |
| BT-163 | Buyer address line 3 | `buyer.address.line3` | `…/cac:AddressLine/cbc:Line` | `…/ram:LineThree` |
| BT-52 | Buyer city | `buyer.address.city` | `…/cbc:CityName` | `…/ram:CityName` |
| BT-53 | Buyer post code | `buyer.address.postCode` | `…/cbc:PostalZone` | `…/ram:PostcodeCode` |
| BT-54 | Buyer country subdivision | `buyer.address.countrySubdivision` | `…/cbc:CountrySubentity` | `…/ram:CountrySubDivisionName` |
| BT-55 | Buyer country code | `buyer.address.countryCode` | `…/cac:Country/cbc:IdentificationCode` | `…/ram:CountryID` |
| BT-56 | Buyer contact point | `buyer.contact.name` | `ACP/cac:Contact/cbc:Name` | `ram:DefinedTradeContact/ram:PersonName` |
| BT-57 | Buyer contact telephone | `buyer.contact.phone` | `ACP/cac:Contact/cbc:Telephone` | `ram:DefinedTradeContact/ram:TelephoneUniversalCommunication/ram:CompleteNumber` |
| BT-58 | Buyer contact email | `buyer.contact.email` | `ACP/cac:Contact/cbc:ElectronicMail` | `ram:DefinedTradeContact/ram:EmailURIUniversalCommunication/ram:URIID` |

## Payee and tax representative (BG-10 to BG-12)

| ID | Term | Model field | UBL | CII |
|---|---|---|---|---|
| BT-59 | Payee name | `payee.name` | `cac:PayeeParty/cac:PartyName/cbc:Name` | `SET/ram:PayeeTradeParty/ram:Name` |
| BT-60 | Payee identifier | `payee.identifier` | `cac:PayeeParty/cac:PartyIdentification/cbc:ID` | `SET/ram:PayeeTradeParty/ram:ID` or `ram:GlobalID` |
| BT-61 | Payee legal registration identifier | `payee.legalRegistrationId` | `cac:PayeeParty/cac:PartyLegalEntity/cbc:CompanyID` | `SET/ram:PayeeTradeParty/ram:SpecifiedLegalOrganization/ram:ID` |
| BT-62 | Tax representative name | `taxRepresentative.name` | `cac:TaxRepresentativeParty/cac:PartyName/cbc:Name` | `AGR/ram:SellerTaxRepresentativeTradeParty/ram:Name` |
| BT-63 | Tax representative VAT identifier | `taxRepresentative.vatId` | `cac:TaxRepresentativeParty/cac:PartyTaxScheme/cbc:CompanyID` | `AGR/ram:SellerTaxRepresentativeTradeParty/ram:SpecifiedTaxRegistration/ram:ID[@schemeID='VA']` |
| BT-64…69, BT-164 | Tax representative address | `taxRepresentative.address.*` | `cac:TaxRepresentativeParty/cac:PostalAddress/*` (as BG-5) | `AGR/ram:SellerTaxRepresentativeTradeParty/ram:PostalTradeAddress/*` (as BG-5) |

## Delivery (BG-13 to BG-15)

| ID | Term | Model field | UBL | CII |
|---|---|---|---|---|
| BT-70 | Deliver-to party name | `delivery.partyName` | `cac:Delivery/cac:DeliveryParty/cac:PartyName/cbc:Name` | `DEL/ram:ShipToTradeParty/ram:Name` |
| BT-71 | Deliver-to location identifier | `delivery.locationId` | `cac:Delivery/cac:DeliveryLocation/cbc:ID` | `DEL/ram:ShipToTradeParty/ram:ID` or `ram:GlobalID` |
| BT-72 | Actual delivery date | `delivery.actualDeliveryDate` | `cac:Delivery/cbc:ActualDeliveryDate` | `DEL/ram:ActualDeliverySupplyChainEvent/ram:OccurrenceDateTime/udt:DateTimeString` |
| BT-73 | Invoicing period start date | `invoicingPeriod.startDate` | `cac:InvoicePeriod/cbc:StartDate` | `SET/ram:BillingSpecifiedPeriod/ram:StartDateTime/udt:DateTimeString` |
| BT-74 | Invoicing period end date | `invoicingPeriod.endDate` | `cac:InvoicePeriod/cbc:EndDate` | `SET/ram:BillingSpecifiedPeriod/ram:EndDateTime/udt:DateTimeString` |
| BT-75…80, BT-165 | Deliver-to address | `delivery.address.*` | `cac:Delivery/cac:DeliveryLocation/cac:Address/*` (as BG-5) | `DEL/ram:ShipToTradeParty/ram:PostalTradeAddress/*` (as BG-5) |

## Payment (BG-16 to BG-19)

| ID | Term | Model field | UBL (`cac:PaymentMeans/…`) | CII (`SET/…`) |
|---|---|---|---|---|
| BT-81 | Payment means type code | `payment.meansCode` | `cbc:PaymentMeansCode` | `ram:SpecifiedTradeSettlementPaymentMeans/ram:TypeCode` |
| BT-82 | Payment means text | `payment.meansText` | `cbc:PaymentMeansCode/@name` | `ram:SpecifiedTradeSettlementPaymentMeans/ram:Information` |
| BT-83 | Remittance information | `payment.remittanceInformation` | `cbc:PaymentID` | `ram:PaymentReference` |
| BT-84 | Payment account identifier | `payment.creditTransfers[].accountId` | `cac:PayeeFinancialAccount/cbc:ID` | `ram:SpecifiedTradeSettlementPaymentMeans/ram:PayeePartyCreditorFinancialAccount/ram:IBANID` (or `ram:ProprietaryID`) |
| BT-85 | Payment account name | `payment.creditTransfers[].accountName` | `cac:PayeeFinancialAccount/cbc:Name` | `…/ram:PayeePartyCreditorFinancialAccount/ram:AccountName` |
| BT-86 | Payment service provider identifier | `payment.creditTransfers[].serviceProviderId` | `cac:PayeeFinancialAccount/cac:FinancialInstitutionBranch/cbc:ID` | `ram:SpecifiedTradeSettlementPaymentMeans/ram:PayeeSpecifiedCreditorFinancialInstitution/ram:BICID` |
| BT-87 | Payment card primary account number | `payment.card.primaryAccountNumber` | `cac:CardAccount/cbc:PrimaryAccountNumberID` | `ram:SpecifiedTradeSettlementPaymentMeans/ram:ApplicableTradeSettlementFinancialCard/ram:ID` |
| BT-88 | Payment card holder name | `payment.card.holderName` | `cac:CardAccount/cbc:HolderName` | `…/ram:ApplicableTradeSettlementFinancialCard/ram:CardholderName` |
| BT-89 | Mandate reference identifier | `payment.directDebit.mandateReference` | `cac:PaymentMandate/cbc:ID` | `ram:SpecifiedTradePaymentTerms/ram:DirectDebitMandateID` |
| BT-90 | Bank assigned creditor identifier | `payment.directDebit.creditorId` | `ASP/cac:PartyIdentification/cbc:ID[@schemeID='SEPA']` (document level) | `ram:CreditorReferenceID` |
| BT-91 | Debited account identifier | `payment.directDebit.debitedAccountId` | `cac:PaymentMandate/cac:PayerFinancialAccount/cbc:ID` | `ram:SpecifiedTradeSettlementPaymentMeans/ram:PayerPartyDebtorFinancialAccount/ram:IBANID` |

## Document level allowances and charges (BG-20, BG-21)

UBL: `cac:AllowanceCharge` with `cbc:ChargeIndicator` `false` (allowance) or `true` (charge).
CII: `SET/ram:SpecifiedTradeAllowanceCharge` with `ram:ChargeIndicator/udt:Indicator`.

| ID | Term | Model field | UBL | CII |
|---|---|---|---|---|
| BT-92 / BT-99 | Amount | `allowances[].amount` / `charges[].amount` | `cbc:Amount` | `ram:ActualAmount` |
| BT-93 / BT-100 | Base amount | `….baseAmount` | `cbc:BaseAmount` | `ram:BasisAmount` |
| BT-94 / BT-101 | Percentage | `….percentage` | `cbc:MultiplierFactorNumeric` | `ram:CalculationPercent` |
| BT-95 / BT-102 | VAT category code | `….vatCategory` | `cac:TaxCategory/cbc:ID` | `ram:CategoryTradeTax/ram:CategoryCode` |
| BT-96 / BT-103 | VAT rate | `….vatRate` | `cac:TaxCategory/cbc:Percent` | `ram:CategoryTradeTax/ram:RateApplicablePercent` |
| BT-97 / BT-104 | Reason | `….reason` | `cbc:AllowanceChargeReason` | `ram:Reason` |
| BT-98 / BT-105 | Reason code | `….reasonCode` | `cbc:AllowanceChargeReasonCode` | `ram:ReasonCode` |

## Document totals (BG-22)

| ID | Term | Model field | UBL | CII (`SET/ram:SpecifiedTradeSettlementHeaderMonetarySummation/…`) | Rule |
|---|---|---|---|---|---|
| BT-106 | Sum of invoice line net amount | `totals.lineNetTotal` | `cac:LegalMonetaryTotal/cbc:LineExtensionAmount` | `ram:LineTotalAmount` | BR-CO-10 |
| BT-107 | Sum of allowances on document level | `totals.allowanceTotal` | `cac:LegalMonetaryTotal/cbc:AllowanceTotalAmount` | `ram:AllowanceTotalAmount` | BR-CO-11 |
| BT-108 | Sum of charges on document level | `totals.chargeTotal` | `cac:LegalMonetaryTotal/cbc:ChargeTotalAmount` | `ram:ChargeTotalAmount` | BR-CO-12 |
| BT-109 | Invoice total amount without VAT | `totals.totalWithoutVat` | `cac:LegalMonetaryTotal/cbc:TaxExclusiveAmount` | `ram:TaxBasisTotalAmount` | BR-CO-13 |
| BT-110 | Invoice total VAT amount | `totals.vatTotal` | `cac:TaxTotal/cbc:TaxAmount` (document currency) | `ram:TaxTotalAmount[@currencyID=BT-5]` | BR-CO-14 |
| BT-111 | Invoice total VAT amount in accounting currency | `totals.vatTotalInAccountingCurrency` | `cac:TaxTotal/cbc:TaxAmount` (tax currency) | `ram:TaxTotalAmount[@currencyID=BT-6]` | |
| BT-112 | Invoice total amount with VAT | `totals.totalWithVat` | `cac:LegalMonetaryTotal/cbc:TaxInclusiveAmount` | `ram:GrandTotalAmount` | BR-CO-15 |
| BT-113 | Paid amount | `totals.paidAmount` | `cac:LegalMonetaryTotal/cbc:PrepaidAmount` | `ram:TotalPrepaidAmount` | |
| BT-114 | Rounding amount | `totals.roundingAmount` | `cac:LegalMonetaryTotal/cbc:PayableRoundingAmount` | `ram:RoundingAmount` | |
| BT-115 | Amount due for payment | `totals.amountDue` | `cac:LegalMonetaryTotal/cbc:PayableAmount` | `ram:DuePayableAmount` | BR-CO-16 |

## VAT breakdown (BG-23)

| ID | Term | Model field | UBL (`cac:TaxTotal/cac:TaxSubtotal/…`) | CII (`SET/ram:ApplicableTradeTax/…`) | Rule |
|---|---|---|---|---|---|
| BT-116 | VAT category taxable amount | `vatBreakdown[].taxableAmount` | `cbc:TaxableAmount` | `ram:BasisAmount` | BR-S-08 and per-category equivalents |
| BT-117 | VAT category tax amount | `vatBreakdown[].taxAmount` | `cbc:TaxAmount` | `ram:CalculatedAmount` | BR-CO-17 |
| BT-118 | VAT category code | `vatBreakdown[].category` | `cac:TaxCategory/cbc:ID` | `ram:CategoryCode` | |
| BT-119 | VAT category rate | `vatBreakdown[].rate` | `cac:TaxCategory/cbc:Percent` | `ram:RateApplicablePercent` | |
| BT-120 | VAT exemption reason text | `vatBreakdown[].exemptionReason` | `cac:TaxCategory/cbc:TaxExemptionReason` | `ram:ExemptionReason` | |
| BT-121 | VAT exemption reason code | `vatBreakdown[].exemptionReasonCode` | `cac:TaxCategory/cbc:TaxExemptionReasonCode` | `ram:ExemptionReasonCode` | |

## Additional supporting documents (BG-24)

| ID | Term | Model field | UBL (`cac:AdditionalDocumentReference/…`) | CII (`AGR/ram:AdditionalReferencedDocument[ram:TypeCode='916']/…`) |
|---|---|---|---|---|
| BT-122 | Supporting document reference | `supportingDocuments[].reference` | `cbc:ID` | `ram:IssuerAssignedID` |
| BT-123 | Supporting document description | `supportingDocuments[].description` | `cbc:DocumentDescription` | `ram:Name` |
| BT-124 | External document location | `supportingDocuments[].externalLocation` | `cac:Attachment/cac:ExternalReference/cbc:URI` | `ram:URIID` |
| BT-125 | Attached document | `supportingDocuments[].attachment` | `cac:Attachment/cbc:EmbeddedDocumentBinaryObject` (`@mimeCode`, `@filename`) | `ram:AttachmentBinaryObject` (`@mimeCode`, `@filename`) |

## Invoice line (BG-25 to BG-32)

UBL paths relative to `cac:InvoiceLine`; CII paths relative to `LINE`.

| ID | Term | Model field | UBL | CII |
|---|---|---|---|---|
| BT-126 | Invoice line identifier | `lines[].id` | `cbc:ID` | `ram:AssociatedDocumentLineDocument/ram:LineID` |
| BT-127 | Invoice line note | `lines[].note` | `cbc:Note` | `ram:AssociatedDocumentLineDocument/ram:IncludedNote/ram:Content` |
| BT-128 | Invoice line object identifier | `lines[].objectId` | `cac:DocumentReference[cbc:DocumentTypeCode='130']/cbc:ID` | `ram:SpecifiedLineTradeSettlement/ram:AdditionalReferencedDocument[ram:TypeCode='130']/ram:IssuerAssignedID` |
| BT-129 | Invoiced quantity | `lines[].quantity` | `cbc:InvoicedQuantity` | `ram:SpecifiedLineTradeDelivery/ram:BilledQuantity` |
| BT-130 | Invoiced quantity unit of measure code | `lines[].unitCode` | `cbc:InvoicedQuantity/@unitCode` | `ram:SpecifiedLineTradeDelivery/ram:BilledQuantity/@unitCode` |
| BT-131 | Invoice line net amount | `lines[].netAmount` | `cbc:LineExtensionAmount` | `ram:SpecifiedLineTradeSettlement/ram:SpecifiedTradeSettlementLineMonetarySummation/ram:LineTotalAmount` |
| BT-132 | Referenced purchase order line reference | `lines[].orderLineReference` | `cac:OrderLineReference/cbc:LineID` | `ram:SpecifiedLineTradeAgreement/ram:BuyerOrderReferencedDocument/ram:LineID` |
| BT-133 | Invoice line buyer accounting reference | `lines[].buyerAccountingReference` | `cbc:AccountingCost` | `ram:SpecifiedLineTradeSettlement/ram:ReceivableSpecifiedTradeAccountingAccount/ram:ID` |
| BT-134 | Invoice line period start date | `lines[].period.startDate` | `cac:InvoicePeriod/cbc:StartDate` | `ram:SpecifiedLineTradeSettlement/ram:BillingSpecifiedPeriod/ram:StartDateTime/udt:DateTimeString` |
| BT-135 | Invoice line period end date | `lines[].period.endDate` | `cac:InvoicePeriod/cbc:EndDate` | `ram:SpecifiedLineTradeSettlement/ram:BillingSpecifiedPeriod/ram:EndDateTime/udt:DateTimeString` |
| BT-136 / BT-141 | Line allowance / charge amount | `lines[].allowances[].amount` / `lines[].charges[].amount` | `cac:AllowanceCharge/cbc:Amount` | `ram:SpecifiedLineTradeSettlement/ram:SpecifiedTradeAllowanceCharge/ram:ActualAmount` |
| BT-137 / BT-142 | Line allowance / charge base amount | `….baseAmount` | `cac:AllowanceCharge/cbc:BaseAmount` | `…/ram:BasisAmount` |
| BT-138 / BT-143 | Line allowance / charge percentage | `….percentage` | `cac:AllowanceCharge/cbc:MultiplierFactorNumeric` | `…/ram:CalculationPercent` |
| BT-139 / BT-144 | Line allowance / charge reason | `….reason` | `cac:AllowanceCharge/cbc:AllowanceChargeReason` | `…/ram:Reason` |
| BT-140 / BT-145 | Line allowance / charge reason code | `….reasonCode` | `cac:AllowanceCharge/cbc:AllowanceChargeReasonCode` | `…/ram:ReasonCode` |
| BT-146 | Item net price | `lines[].price.netPrice` | `cac:Price/cbc:PriceAmount` | `ram:SpecifiedLineTradeAgreement/ram:NetPriceProductTradePrice/ram:ChargeAmount` |
| BT-147 | Item price discount | `lines[].price.discount` | `cac:Price/cac:AllowanceCharge/cbc:Amount` | `ram:SpecifiedLineTradeAgreement/ram:GrossPriceProductTradePrice/ram:AppliedTradeAllowanceCharge/ram:ActualAmount` |
| BT-148 | Item gross price | `lines[].price.grossPrice` | `cac:Price/cac:AllowanceCharge/cbc:BaseAmount` | `ram:SpecifiedLineTradeAgreement/ram:GrossPriceProductTradePrice/ram:ChargeAmount` |
| BT-149 | Item price base quantity | `lines[].price.baseQuantity` | `cac:Price/cbc:BaseQuantity` | `ram:SpecifiedLineTradeAgreement/ram:NetPriceProductTradePrice/ram:BasisQuantity` |
| BT-150 | Item price base quantity unit code | `lines[].price.baseQuantityUnitCode` | `cac:Price/cbc:BaseQuantity/@unitCode` | `…/ram:BasisQuantity/@unitCode` |
| BT-151 | Invoiced item VAT category code | `lines[].vat.category` | `cac:Item/cac:ClassifiedTaxCategory/cbc:ID` | `ram:SpecifiedLineTradeSettlement/ram:ApplicableTradeTax/ram:CategoryCode` |
| BT-152 | Invoiced item VAT rate | `lines[].vat.rate` | `cac:Item/cac:ClassifiedTaxCategory/cbc:Percent` | `ram:SpecifiedLineTradeSettlement/ram:ApplicableTradeTax/ram:RateApplicablePercent` |
| BT-153 | Item name | `lines[].item.name` | `cac:Item/cbc:Name` | `ram:SpecifiedTradeProduct/ram:Name` |
| BT-154 | Item description | `lines[].item.description` | `cac:Item/cbc:Description` | `ram:SpecifiedTradeProduct/ram:Description` |
| BT-155 | Item seller's identifier | `lines[].item.sellerItemId` | `cac:Item/cac:SellersItemIdentification/cbc:ID` | `ram:SpecifiedTradeProduct/ram:SellerAssignedID` |
| BT-156 | Item buyer's identifier | `lines[].item.buyerItemId` | `cac:Item/cac:BuyersItemIdentification/cbc:ID` | `ram:SpecifiedTradeProduct/ram:BuyerAssignedID` |
| BT-157 | Item standard identifier | `lines[].item.standardItemId` | `cac:Item/cac:StandardItemIdentification/cbc:ID` (`@schemeID`) | `ram:SpecifiedTradeProduct/ram:GlobalID` (`@schemeID`) |
| BT-158 | Item classification identifier | `lines[].item.classifications[]` | `cac:Item/cac:CommodityClassification/cbc:ItemClassificationCode` (`@listID`, `@listVersionID`) | `ram:SpecifiedTradeProduct/ram:DesignatedProductClassification/ram:ClassCode` (`@listID`, `@listVersionID`) |
| BT-159 | Item country of origin | `lines[].item.originCountryCode` | `cac:Item/cac:OriginCountry/cbc:IdentificationCode` | `ram:SpecifiedTradeProduct/ram:OriginTradeCountry/ram:ID` |
| BT-160 | Item attribute name | `lines[].item.attributes[].name` | `cac:Item/cac:AdditionalItemProperty/cbc:Name` | `ram:SpecifiedTradeProduct/ram:ApplicableProductCharacteristic/ram:Description` |
| BT-161 | Item attribute value | `lines[].item.attributes[].value` | `cac:Item/cac:AdditionalItemProperty/cbc:Value` | `ram:SpecifiedTradeProduct/ram:ApplicableProductCharacteristic/ram:Value` |

## Calculation notes

- Amounts are integer hundredths (`Money`); quantities, prices and rates are decimal strings.
- BT-131 = BT-146 × BT-129 ÷ BT-149 (default 1), rounded once to two decimals, + BT-141 − BT-136.
- BT-117 is rounded once per VAT group (category + rate), never per line.
- Rounding is half away from zero, so a credit note with negated quantities mirrors its invoice.
- Categories Z, E, AE, K, G, O always carry a tax amount of zero.
