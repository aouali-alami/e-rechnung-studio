import { Field, ID, InputType, Int, ObjectType, createUnionType } from '@nestjs/graphql';
import {
  ActorType,
  DocumentFormat,
  InvoiceStatus,
  InvoiceType,
  MemberRole,
  ProcessingStatus,
  ReceiveSource,
} from '@prisma/client';
import { Money, ValidationIssue, ValidationReport } from './common.types';
import { ConnectionType } from './connection';
import { JSONScalar } from './json.scalar';
import { DateScalar, DateTimeScalar, DecimalScalar } from './scalars';

// ---------------------------------------------------------------- customers & products

@ObjectType()
export class Customer {
  @Field(() => ID) id: string;
  @Field(() => String, { nullable: true }) customerNumber: string | null;
  @Field() name: string;
  @Field(() => String, { nullable: true }) contactName: string | null;
  @Field(() => String, { nullable: true }) email: string | null;
  @Field(() => String, { nullable: true }) phone: string | null;
  @Field(() => String, { nullable: true }) street: string | null;
  @Field(() => String, { nullable: true }) addressLine2: string | null;
  @Field(() => String, { nullable: true }) postCode: string | null;
  @Field(() => String, { nullable: true }) city: string | null;
  @Field() countryCode: string;
  @Field(() => String, { nullable: true }) vatId: string | null;
  @Field(() => String, {
    nullable: true,
    description: 'BT-10; the Leitweg-ID for public sector customers',
  })
  buyerReference: string | null;
  @Field(() => String, { nullable: true }) electronicAddress: string | null;
  @Field(() => String, { nullable: true }) electronicAddressScheme: string | null;
  @Field() publicSector: boolean;
  @Field(() => Int, { nullable: true }) paymentTermsDays: number | null;
  @Field(() => DateTimeScalar) createdAt: Date;
}

@ObjectType()
export class Product {
  @Field(() => ID) id: string;
  @Field(() => String, { nullable: true }) sku: string | null;
  @Field() name: string;
  @Field(() => String, { nullable: true }) description: string | null;
  @Field() unitCode: string;
  @Field(() => DecimalScalar) unitPrice: string;
  @Field() vatCategory: string;
  @Field(() => DecimalScalar) vatRate: string;
  @Field(() => DateTimeScalar) createdAt: Date;
}

@ObjectType()
export class CustomerConnection extends ConnectionType(Customer, 'Customer') {}

@ObjectType()
export class ProductConnection extends ConnectionType(Product, 'Product') {}

// ---------------------------------------------------------------- invoices

@ObjectType()
export class InvoiceLine {
  @Field(() => ID) id: string;
  @Field(() => Int) position: number;
  @Field(() => String, { nullable: true }) productId: string | null;
  @Field() name: string;
  @Field(() => String, { nullable: true }) description: string | null;
  @Field(() => DecimalScalar) quantity: string;
  @Field() unitCode: string;
  @Field(() => DecimalScalar) unitPrice: string;
  @Field() vatCategory: string;
  @Field(() => DecimalScalar) vatRate: string;
  @Field(() => Money) netAmount: Money;
}

@ObjectType({ description: 'Document totals (BG-22) as calculated by the EN 16931 rules' })
export class InvoiceTotals {
  @Field(() => Money) lineNetTotal: Money;
  @Field(() => Money) allowanceTotal: Money;
  @Field(() => Money) chargeTotal: Money;
  @Field(() => Money) totalWithoutVat: Money;
  @Field(() => Money) vatTotal: Money;
  @Field(() => Money) totalWithVat: Money;
  @Field(() => Money) paidAmount: Money;
  @Field(() => Money) amountDue: Money;
}

@ObjectType({ description: 'VAT breakdown per category and rate (BG-23)' })
export class VatBreakdown {
  @Field() category: string;
  @Field(() => DecimalScalar, { nullable: true }) rate: string | null;
  @Field(() => Money) taxableAmount: Money;
  @Field(() => Money) taxAmount: Money;
  @Field(() => String, { nullable: true }) exemptionReason: string | null;
}

@ObjectType()
export class Document {
  @Field(() => ID) id: string;
  @Field(() => DocumentFormat) format: DocumentFormat;
  @Field(() => ProcessingStatus) status: ProcessingStatus;
  @Field(() => String, { nullable: true }) sha256: string | null;
  @Field(() => String, { nullable: true }) fileName: string | null;
  @Field(() => Int, { nullable: true }) size: number | null;
  @Field(() => String, { nullable: true }) failureReason: string | null;
  @Field(() => DateTimeScalar) updatedAt: Date;
  invoiceId: string | null;
  receivedInvoiceId: string | null;
  organizationId: string;
}

@ObjectType()
export class AuditEvent {
  @Field(() => ID) id: string;
  @Field(() => ActorType) actorType: ActorType;
  @Field(() => String, { nullable: true }) actorLabel: string | null;
  @Field() action: string;
  @Field() entityType: string;
  @Field(() => String, { nullable: true }) entityId: string | null;
  @Field(() => JSONScalar) metadata: unknown;
  @Field(() => DateTimeScalar) createdAt: Date;
}

@ObjectType()
export class Invoice {
  @Field(() => ID) id: string;
  @Field(() => String, { nullable: true, description: 'Assigned on finalize; null while DRAFT' })
  number: string | null;
  @Field(() => InvoiceStatus) status: InvoiceStatus;
  @Field(() => InvoiceType) type: InvoiceType;
  @Field(() => DateScalar) issueDate: Date;
  @Field(() => DateScalar, { nullable: true }) dueDate: Date | null;
  @Field(() => DateScalar, { nullable: true }) deliveryDate: Date | null;
  @Field(() => DateScalar, { nullable: true }) servicePeriodStart: Date | null;
  @Field(() => DateScalar, { nullable: true }) servicePeriodEnd: Date | null;
  @Field() currency: string;
  @Field(() => String, { nullable: true }) buyerReference: string | null;
  @Field(() => String, { nullable: true }) purchaseOrderReference: string | null;
  @Field(() => String, { nullable: true }) note: string | null;
  @Field(() => String, { nullable: true }) paymentTerms: string | null;
  @Field(() => DateTimeScalar) createdAt: Date;
  @Field(() => DateTimeScalar) updatedAt: Date;
  @Field(() => DateTimeScalar, { nullable: true }) finalizedAt: Date | null;
  @Field(() => DateTimeScalar, { nullable: true }) sentAt: Date | null;
  @Field(() => DateTimeScalar, { nullable: true }) paidAt: Date | null;
  @Field(() => DateTimeScalar, { nullable: true }) cancelledAt: Date | null;
  customerId: string;
  originalInvoiceId: string | null;
  organizationId: string;
  snapshot: unknown;
  netCents: bigint;
  vatCents: bigint;
  grossCents: bigint;
  dueCents: bigint;
}

@ObjectType()
export class InvoiceConnection extends ConnectionType(Invoice, 'Invoice') {}

@ObjectType({
  description: 'Business validation failed; nothing was changed and no number was used',
})
export class InvoiceValidationFailed {
  @Field() message: string;
  @Field(() => [ValidationIssue]) issues: ValidationIssue[];
}

@ObjectType({ description: 'The number derived from the format already exists' })
export class NumberingConflict {
  @Field() message: string;
  @Field() number: string;
}

@ObjectType({
  description: 'The invoice is no longer a draft (or not in a state that allows this)',
})
export class InvoiceNotEditable {
  @Field() message: string;
  @Field(() => InvoiceStatus) status: InvoiceStatus;
}

@ObjectType()
export class DeletedInvoice {
  @Field(() => ID) id: string;
}

const resolveResultType = (value: Record<string, unknown>) => {
  if ('issues' in value) return InvoiceValidationFailed;
  if ('number' in value && 'message' in value && !('id' in value)) return NumberingConflict;
  if ('status' in value && 'message' in value && !('id' in value)) return InvoiceNotEditable;
  if ('id' in value && Object.keys(value).length === 1) return DeletedInvoice;
  return Invoice;
};

export const FinalizeInvoiceResult = createUnionType({
  name: 'FinalizeInvoiceResult',
  types: () => [Invoice, InvoiceValidationFailed, NumberingConflict, InvoiceNotEditable] as const,
  resolveType: resolveResultType,
});

export const SaveDraftInvoiceResult = createUnionType({
  name: 'SaveDraftInvoiceResult',
  types: () => [Invoice, InvoiceValidationFailed, InvoiceNotEditable] as const,
  resolveType: resolveResultType,
});

export const InvoiceTransitionResult = createUnionType({
  name: 'InvoiceTransitionResult',
  types: () => [Invoice, InvoiceNotEditable] as const,
  resolveType: resolveResultType,
});

export const DeleteDraftInvoiceResult = createUnionType({
  name: 'DeleteDraftInvoiceResult',
  types: () => [DeletedInvoice, InvoiceNotEditable] as const,
  resolveType: resolveResultType,
});

// ---------------------------------------------------------------- received invoices

@ObjectType()
export class ReceivedInvoice {
  @Field(() => ID) id: string;
  @Field(() => DocumentFormat, { nullable: true }) detectedFormat: DocumentFormat | null;
  @Field(() => String, { nullable: true, description: 'UBL_INVOICE, UBL_CREDIT_NOTE, CII or PDF' })
  syntax: string | null;
  @Field(() => ProcessingStatus) status: ProcessingStatus;
  @Field() originalFileName: string;
  @Field(() => String, { nullable: true }) supplierName: string | null;
  @Field(() => String, { nullable: true }) invoiceNumber: string | null;
  @Field(() => DateScalar, { nullable: true }) issueDate: Date | null;
  @Field(() => DateScalar, { nullable: true }) dueDate: Date | null;
  @Field(() => String, { nullable: true }) currency: string | null;
  @Field(() => String, { nullable: true }) failureReason: string | null;
  @Field(() => DateTimeScalar) receivedAt: Date;
  @Field(() => ReceiveSource) source: ReceiveSource;
  organizationId: string;
  parsed: unknown;
  iban: string | null;
  netCents: bigint | null;
  vatCents: bigint | null;
  grossCents: bigint | null;
  dueCents: bigint | null;
  createdAt: Date;
}

@ObjectType()
export class ReceivedInvoiceConnection extends ConnectionType(ReceivedInvoice, 'ReceivedInvoice') {}

// ---------------------------------------------------------------- organization, members, integrations

@ObjectType()
export class Organization {
  @Field(() => ID) id: string;
  @Field() name: string;
  @Field(() => String, { nullable: true }) street: string | null;
  @Field(() => String, { nullable: true }) addressLine2: string | null;
  @Field(() => String, { nullable: true }) postCode: string | null;
  @Field(() => String, { nullable: true }) city: string | null;
  @Field() countryCode: string;
  @Field(() => String, { nullable: true }) vatId: string | null;
  @Field(() => String, { nullable: true }) taxNumber: string | null;
  @Field(() => String, { nullable: true }) registrationId: string | null;
  @Field(() => String, { nullable: true }) legalInfo: string | null;
  @Field(() => String, { nullable: true }) email: string | null;
  @Field(() => String, { nullable: true }) phone: string | null;
  @Field(() => String, { nullable: true }) contactName: string | null;
  @Field(() => String, { nullable: true }) bankName: string | null;
  @Field() invoiceNumberFormat: string;
  @Field() creditNoteNumberFormat: string;
  @Field() numberingResetsYearly: boolean;
  @Field(() => Int) paymentTermsDays: number;
  @Field() smallBusiness: boolean;
  @Field(() => String, { nullable: true }) smallBusinessText: string | null;
  @Field(() => String, { nullable: true }) reverseChargeText: string | null;
  @Field(() => String, { nullable: true }) intraCommunityText: string | null;
  @Field(() => DateTimeScalar, { nullable: true }) onboardedAt: Date | null;
  iban: string | null;
  bic: string | null;
}

@ObjectType()
export class Member {
  @Field(() => ID) id: string;
  @Field(() => MemberRole) role: MemberRole;
  @Field() userId: string;
  @Field() email: string;
  @Field() name: string;
  @Field(() => DateTimeScalar) createdAt: Date;
}

@ObjectType()
export class Invitation {
  @Field(() => ID) id: string;
  @Field() email: string;
  @Field(() => MemberRole) role: MemberRole;
  @Field(() => DateTimeScalar) expiresAt: Date;
  @Field(() => String, {
    nullable: true,
    description: 'Only returned right after creating the invitation',
  })
  acceptUrl?: string | null;
}

@ObjectType()
export class Membership {
  @Field() organizationId: string;
  @Field() organizationName: string;
  @Field(() => MemberRole) role: MemberRole;
}

@ObjectType()
export class User {
  @Field(() => ID) id: string;
  @Field() email: string;
  @Field() name: string;
  @Field() locale: string;
}

@ObjectType()
export class Me {
  @Field(() => User, { nullable: true, description: 'Null when authenticated with an API key' })
  user: User | null;
  @Field(() => MemberRole) role: MemberRole;
  @Field() organizationId: string;
  @Field(() => [Membership]) memberships: Membership[];
}

@ObjectType()
export class ApiKey {
  @Field(() => ID) id: string;
  @Field() name: string;
  @Field() prefix: string;
  @Field(() => DateTimeScalar, { nullable: true }) lastUsedAt: Date | null;
  @Field(() => DateTimeScalar, { nullable: true }) revokedAt: Date | null;
  @Field(() => DateTimeScalar) createdAt: Date;
}

@ObjectType()
export class CreatedApiKey {
  @Field(() => ApiKey) apiKey: ApiKey;
  @Field({ description: 'The full key. It is shown only once.' }) secret: string;
}

@ObjectType()
export class WebhookDelivery {
  @Field(() => ID) id: string;
  @Field() eventId: string;
  @Field() eventType: string;
  @Field() status: string;
  @Field(() => Int) attempts: number;
  @Field(() => Int, { nullable: true }) responseStatus: number | null;
  @Field(() => String, { nullable: true }) error: string | null;
  @Field(() => DateTimeScalar) createdAt: Date;
  @Field(() => DateTimeScalar, { nullable: true }) deliveredAt: Date | null;
}

@ObjectType()
export class Webhook {
  @Field(() => ID) id: string;
  @Field() url: string;
  @Field(() => [String]) events: string[];
  @Field() active: boolean;
  @Field(() => DateTimeScalar) createdAt: Date;
}

@ObjectType()
export class CreatedWebhook {
  @Field(() => Webhook) webhook: Webhook;
  @Field({ description: 'Signing secret for the X-Signature header. It is shown only once.' })
  secret: string;
}

// ---------------------------------------------------------------- dashboard & archive

@ObjectType()
export class StatusCount {
  @Field(() => InvoiceStatus) status: InvoiceStatus;
  @Field(() => Int) count: number;
}

@ObjectType()
export class ValidationProblem {
  @Field() documentId: string;
  @Field(() => DocumentFormat) format: DocumentFormat;
  @Field(() => ProcessingStatus) status: ProcessingStatus;
  @Field(() => String, { nullable: true }) reason: string | null;
  @Field(() => String, { nullable: true }) invoiceId: string | null;
  @Field(() => String, { nullable: true }) receivedInvoiceId: string | null;
  @Field(() => String, { nullable: true }) label: string | null;
  @Field(() => DateTimeScalar) updatedAt: Date;
}

@ObjectType()
export class Dashboard {
  @Field(() => Money) openAmount: Money;
  @Field(() => Int) openCount: number;
  @Field(() => Money) overdueAmount: Money;
  @Field(() => Int) overdueCount: number;
  @Field(() => [StatusCount]) countsByStatus: StatusCount[];
  @Field(() => [ReceivedInvoice]) recentReceived: ReceivedInvoice[];
  @Field(() => [ValidationProblem]) validationProblems: ValidationProblem[];
  @Field() onboarded: boolean;
}

@ObjectType()
export class ArchiveYear {
  @Field(() => Int) year: number;
  @Field(() => Int) documents: number;
  @Field(() => Int) issued: number;
  @Field(() => Int) received: number;
}

@ObjectType()
export class ArchiveEntry {
  @Field(() => ID) id: string;
  @Field(() => Int) seq: number;
  @Field() kind: string;
  @Field() fileName: string;
  @Field(() => String, { nullable: true }) invoiceNumber: string | null;
  @Field() mimeType: string;
  @Field(() => Int) size: number;
  @Field() sha256: string;
  @Field() prevHash: string;
  @Field() chainHash: string;
  @Field(() => DateTimeScalar) createdAt: Date;
}

@ObjectType()
export class ArchiveEntryPage {
  @Field(() => [ArchiveEntry]) nodes: ArchiveEntry[];
  @Field(() => Int) total: number;
}

@ObjectType()
export class BrokenChainEntry {
  @Field(() => Int) seq: number;
  @Field() entryId: string;
  @Field() reason: string;
}

@ObjectType()
export class ChainVerification {
  @Field() valid: boolean;
  @Field(() => Int) entries: number;
  @Field(() => BrokenChainEntry, { nullable: true }) brokenAt?: BrokenChainEntry;
  @Field() lastHash: string;
}

// ---------------------------------------------------------------- inputs

@InputType()
export class InvoiceLineInput {
  @Field(() => String, { nullable: true }) productId?: string | null;
  @Field() name: string;
  @Field(() => String, { nullable: true }) description?: string | null;
  @Field(() => DecimalScalar) quantity: string;
  @Field({ defaultValue: 'C62' }) unitCode: string;
  @Field(() => DecimalScalar) unitPrice: string;
  @Field({ defaultValue: 'S' }) vatCategory: string;
  @Field(() => DecimalScalar, { defaultValue: '19' }) vatRate: string;
}

@InputType()
export class InvoiceInput {
  @Field() customerId: string;
  @Field(() => DateScalar) issueDate: string;
  @Field(() => DateScalar, { nullable: true }) dueDate?: string | null;
  @Field(() => DateScalar, { nullable: true }) deliveryDate?: string | null;
  @Field(() => DateScalar, { nullable: true }) servicePeriodStart?: string | null;
  @Field(() => DateScalar, { nullable: true }) servicePeriodEnd?: string | null;
  @Field({ defaultValue: 'EUR' }) currency: string;
  @Field(() => String, { nullable: true }) buyerReference?: string | null;
  @Field(() => String, { nullable: true }) purchaseOrderReference?: string | null;
  @Field(() => String, { nullable: true }) note?: string | null;
  @Field(() => String, { nullable: true }) paymentTerms?: string | null;
  @Field(() => [InvoiceLineInput], { defaultValue: [] }) lines: InvoiceLineInput[];
}

@InputType()
export class InvoiceFilterInput {
  @Field(() => InvoiceStatus, { nullable: true }) status?: InvoiceStatus | null;
  @Field(() => InvoiceType, { nullable: true }) type?: InvoiceType | null;
  @Field(() => String, { nullable: true }) customerId?: string | null;
  @Field(() => DateScalar, { nullable: true }) issuedFrom?: string | null;
  @Field(() => DateScalar, { nullable: true }) issuedTo?: string | null;
  @Field(() => String, { nullable: true }) search?: string | null;
}

@InputType()
export class CustomerInput {
  @Field(() => String, { nullable: true }) customerNumber?: string | null;
  @Field() name: string;
  @Field(() => String, { nullable: true }) contactName?: string | null;
  @Field(() => String, { nullable: true }) email?: string | null;
  @Field(() => String, { nullable: true }) phone?: string | null;
  @Field(() => String, { nullable: true }) street?: string | null;
  @Field(() => String, { nullable: true }) addressLine2?: string | null;
  @Field(() => String, { nullable: true }) postCode?: string | null;
  @Field(() => String, { nullable: true }) city?: string | null;
  @Field({ defaultValue: 'DE' }) countryCode: string;
  @Field(() => String, { nullable: true }) vatId?: string | null;
  @Field(() => String, { nullable: true }) buyerReference?: string | null;
  @Field(() => String, { nullable: true }) electronicAddress?: string | null;
  @Field(() => String, { nullable: true }) electronicAddressScheme?: string | null;
  @Field({ defaultValue: false }) publicSector: boolean;
  @Field(() => Int, { nullable: true }) paymentTermsDays?: number | null;
}

@InputType()
export class ProductInput {
  @Field(() => String, { nullable: true }) sku?: string | null;
  @Field() name: string;
  @Field(() => String, { nullable: true }) description?: string | null;
  @Field({ defaultValue: 'C62' }) unitCode: string;
  @Field(() => DecimalScalar) unitPrice: string;
  @Field({ defaultValue: 'S' }) vatCategory: string;
  @Field(() => DecimalScalar, { defaultValue: '19' }) vatRate: string;
}

@InputType()
export class OrganizationSettingsInput {
  @Field() name: string;
  @Field(() => String, { nullable: true }) street?: string | null;
  @Field(() => String, { nullable: true }) addressLine2?: string | null;
  @Field(() => String, { nullable: true }) postCode?: string | null;
  @Field(() => String, { nullable: true }) city?: string | null;
  @Field({ defaultValue: 'DE' }) countryCode: string;
  @Field(() => String, { nullable: true }) vatId?: string | null;
  @Field(() => String, { nullable: true }) taxNumber?: string | null;
  @Field(() => String, { nullable: true }) registrationId?: string | null;
  @Field(() => String, { nullable: true }) legalInfo?: string | null;
  @Field(() => String, { nullable: true }) email?: string | null;
  @Field(() => String, { nullable: true }) phone?: string | null;
  @Field(() => String, { nullable: true }) contactName?: string | null;
  @Field(() => String, { nullable: true }) iban?: string | null;
  @Field(() => String, { nullable: true }) bic?: string | null;
  @Field(() => String, { nullable: true }) bankName?: string | null;
  @Field({ defaultValue: 'RE-{YYYY}-{SEQ:5}' }) invoiceNumberFormat: string;
  @Field({ defaultValue: 'GS-{YYYY}-{SEQ:5}' }) creditNoteNumberFormat: string;
  @Field({ defaultValue: true }) numberingResetsYearly: boolean;
  @Field(() => Int, { defaultValue: 14 }) paymentTermsDays: number;
  @Field({ defaultValue: false }) smallBusiness: boolean;
  @Field(() => String, { nullable: true }) smallBusinessText?: string | null;
  @Field(() => String, { nullable: true }) reverseChargeText?: string | null;
  @Field(() => String, { nullable: true }) intraCommunityText?: string | null;
}

@InputType()
export class WebhookInput {
  @Field() url: string;
  @Field(() => [String]) events: string[];
}

export { ValidationReport };
