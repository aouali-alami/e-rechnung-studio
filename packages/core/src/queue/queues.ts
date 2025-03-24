import type { DocumentFormat } from '@prisma/client';

export const QUEUES = {
  generateDocument: 'generate-document',
  validateDocument: 'validate-document',
  parseReceived: 'parse-received',
  deliverWebhook: 'deliver-webhook',
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

export interface GenerateDocumentJob {
  organizationId: string;
  invoiceId: string;
  format: DocumentFormat;
}

export interface ValidateDocumentJob {
  organizationId: string;
  documentId: string;
}

export interface ParseReceivedJob {
  organizationId: string;
  receivedInvoiceId: string;
}

export type DeliverWebhookJob =
  | { kind: 'dispatch'; organizationId: string; event: DomainEventPayload }
  | { kind: 'deliver'; organizationId: string; deliveryId: string };

export interface DomainEventPayload {
  id: string;
  type: DomainEventType;
  organizationId: string;
  occurredAt: string;
  data: Record<string, unknown>;
}

export type DomainEventType =
  'invoice.finalized' | 'document.processed' | 'validation.failed' | 'invoice.received';

export const WEBHOOK_EVENT_TYPES: readonly DomainEventType[] = [
  'invoice.finalized',
  'document.processed',
  'validation.failed',
  'invoice.received',
];

/** Retries with exponential backoff: 2 s, 4 s, 8 s, 16 s, 32 s. */
export const DEFAULT_JOB_OPTIONS = {
  attempts: 5,
  backoff: { type: 'exponential', delay: 2000 },
  removeOnComplete: { age: 24 * 3600, count: 1000 },
  removeOnFail: { age: 7 * 24 * 3600 },
} as const;

/** Outbox event types and the queue each one feeds. */
export const OUTBOX_TYPES = {
  generateDocuments: 'generate-documents',
  parseReceived: 'parse-received',
} as const;
