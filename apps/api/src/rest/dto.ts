import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/**
 * OpenAPI documentation classes for the REST API. Validation itself uses the shared
 * Zod schemas (packages/shared), so REST, GraphQL and the web forms apply the same rules.
 * Decimal values (quantities, prices, rates) are strings to avoid binary floating point;
 * amounts in responses are integer cents.
 */
export class InvoiceLineDto {
  @ApiPropertyOptional({ format: 'uuid' }) productId?: string;
  @ApiProperty({ example: 'Webentwicklung' }) name: string;
  @ApiPropertyOptional() description?: string;
  @ApiProperty({ example: '8', description: 'Decimal string' }) quantity: string;
  @ApiProperty({ example: 'HUR', description: 'UN/ECE Rec. 20 unit code', default: 'C62' })
  unitCode: string;
  @ApiProperty({ example: '95.00', description: 'Net unit price as decimal string' })
  unitPrice: string;
  @ApiProperty({ enum: ['S', 'AE', 'K', 'E', 'Z', 'O'], default: 'S' }) vatCategory: string;
  @ApiProperty({ example: '19', description: 'Decimal string; 0 for AE, K, E, Z' }) vatRate: string;
}

export class InvoiceDraftDto {
  @ApiProperty({ format: 'uuid' }) customerId: string;
  @ApiProperty({ example: '2025-04-01' }) issueDate: string;
  @ApiPropertyOptional({
    example: '2025-04-15',
    description: 'Defaults to issue date + payment terms',
  })
  dueDate?: string;
  @ApiPropertyOptional({ example: '2026-09-30' }) deliveryDate?: string;
  @ApiPropertyOptional() servicePeriodStart?: string;
  @ApiPropertyOptional() servicePeriodEnd?: string;
  @ApiPropertyOptional({ default: 'EUR' }) currency?: string;
  @ApiPropertyOptional({
    description: 'BT-10, e.g. the Leitweg-ID; defaults to the customer value',
  })
  buyerReference?: string;
  @ApiPropertyOptional() purchaseOrderReference?: string;
  @ApiPropertyOptional() note?: string;
  @ApiPropertyOptional() paymentTerms?: string;
  @ApiProperty({ type: [InvoiceLineDto] }) lines: InvoiceLineDto[];
}

export class CustomerDto {
  @ApiProperty({ example: 'Beispiel Kunde AG' }) name: string;
  @ApiPropertyOptional() customerNumber?: string;
  @ApiPropertyOptional() contactName?: string;
  @ApiPropertyOptional() email?: string;
  @ApiPropertyOptional() phone?: string;
  @ApiPropertyOptional() street?: string;
  @ApiPropertyOptional() postCode?: string;
  @ApiPropertyOptional() city?: string;
  @ApiPropertyOptional({ default: 'DE' }) countryCode?: string;
  @ApiPropertyOptional({ example: 'DE123456789' }) vatId?: string;
  @ApiPropertyOptional({ description: 'BT-10; the Leitweg-ID for public sector customers' })
  buyerReference?: string;
  @ApiPropertyOptional() publicSector?: boolean;
}

export class MoneyView {
  @ApiProperty({ example: 90440, description: 'Integer cents' }) amount: number;
  @ApiProperty({ example: 'EUR' }) currency: string;
}

export class DocumentView {
  @ApiProperty() id: string;
  @ApiProperty({ enum: ['XRECHNUNG_UBL', 'XRECHNUNG_CII', 'ZUGFERD', 'PDF'] }) format: string;
  @ApiProperty({ enum: ['QUEUED', 'PROCESSING', 'VALID', 'INVALID', 'FAILED'] }) status: string;
  @ApiPropertyOptional() sha256?: string | null;
  @ApiPropertyOptional() failureReason?: string | null;
}

export class InvoiceView {
  @ApiProperty() id: string;
  @ApiPropertyOptional({ nullable: true, example: 'RE-2026-00042' }) number: string | null;
  @ApiProperty({ enum: ['DRAFT', 'FINALIZED', 'SENT', 'PAID', 'CANCELLED'] }) status: string;
  @ApiProperty({ enum: ['INVOICE', 'CREDIT_NOTE'] }) type: string;
  @ApiProperty() issueDate: string;
  @ApiPropertyOptional() dueDate?: string;
  @ApiProperty() customerId: string;
  @ApiPropertyOptional() buyerReference?: string | null;
  @ApiProperty({ type: MoneyView }) totalWithoutVat: MoneyView;
  @ApiProperty({ type: MoneyView }) vatTotal: MoneyView;
  @ApiProperty({ type: MoneyView }) totalWithVat: MoneyView;
  @ApiProperty({ type: MoneyView }) amountDue: MoneyView;
  @ApiProperty({ type: [DocumentView] }) documents: DocumentView[];
  @ApiPropertyOptional({ description: 'Pre-validation issues of a draft' }) issues?: unknown[];
  @ApiPropertyOptional({ description: 'Canonical EN 16931 invoice' }) canonical?: unknown;
}
