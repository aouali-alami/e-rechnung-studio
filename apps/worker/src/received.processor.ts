import {
  centsToBigInt,
  EventsService,
  type ParseReceivedJob,
  PrismaService,
  QueueService,
  StorageService,
  ZugferdClient,
} from '@erechnung/core';
import {
  detectFormat,
  fromCii,
  fromUbl,
  type Invoice as CanonicalInvoice,
  InvoiceReadError,
  XmlReadError,
} from '@erechnung/einvoice';
import { Injectable } from '@nestjs/common';
import type { DocumentFormat, Prisma } from '@prisma/client';
import { PermanentError } from './documents.processor';

/**
 * Parses a received invoice: extracts the XML from a ZUGFeRD PDF if needed, maps it to
 * the canonical model for the readable view and bookkeeping fields, then queues the
 * validation of the original file.
 */
@Injectable()
export class ReceivedProcessor {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly zugferd: ZugferdClient,
    private readonly queues: QueueService,
    private readonly events: EventsService,
  ) {}

  async parse(job: ParseReceivedJob): Promise<void> {
    const db = this.prisma.tenant(job.organizationId);
    const received = await db.receivedInvoice.findUnique({ where: { id: job.receivedInvoiceId } });
    const original = await db.document.findFirst({
      where: { receivedInvoiceId: job.receivedInvoiceId, format: 'ORIGINAL' },
    });
    if (!received || !original?.storageKey)
      throw new PermanentError('Received invoice or its file is missing');
    await db.receivedInvoice.update({ where: { id: received.id }, data: { status: 'PROCESSING' } });

    const body = await this.storage.get(original.storageKey);
    let xml: Buffer | null = body;
    let detectedFormat: DocumentFormat;
    if (detectFormat(new Uint8Array(body)) === 'PDF') {
      xml = await this.zugferd.extract(body);
      detectedFormat = 'ZUGFERD';
      if (!xml) {
        await this.fail(
          job,
          'PDF',
          'The PDF contains no structured invoice data (no ZUGFeRD/Factur-X XML attached).',
        );
        return;
      }
    } else {
      detectedFormat =
        detectFormat(new Uint8Array(body)) === 'CII' ? 'XRECHNUNG_CII' : 'XRECHNUNG_UBL';
    }

    let invoice: CanonicalInvoice;
    try {
      invoice = detectFormat(new Uint8Array(xml)) === 'CII' ? fromCii(xml) : fromUbl(xml);
    } catch (error) {
      if (error instanceof InvoiceReadError || error instanceof XmlReadError) {
        await this.fail(job, detectedFormat, `The invoice could not be read: ${error.message}`);
        return;
      }
      throw error;
    }

    const cents = (value: number | undefined) =>
      value === undefined ? null : centsToBigInt(value);
    const date = (value: string | undefined) =>
      value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00.000Z`) : null;
    await db.receivedInvoice.update({
      where: { id: received.id },
      data: {
        detectedFormat,
        supplierName: invoice.seller.name || null,
        invoiceNumber: invoice.number || null,
        issueDate: date(invoice.issueDate),
        dueDate: date(invoice.dueDate),
        currency: invoice.currency || null,
        netCents: cents(invoice.totals.totalWithoutVat.amount),
        vatCents: cents(invoice.totals.vatTotal?.amount),
        grossCents: cents(invoice.totals.totalWithVat.amount),
        dueCents: cents(invoice.totals.amountDue.amount),
        iban: invoice.payment?.creditTransfers[0]?.accountId ?? null,
        parsed: invoice as unknown as Prisma.InputJsonObject,
        failureReason: null,
      },
    });
    await this.queues.validateDocument({
      organizationId: job.organizationId,
      documentId: original.id,
    });
  }

  private async fail(
    job: ParseReceivedJob,
    detectedFormat: DocumentFormat,
    reason: string,
  ): Promise<void> {
    await this.prisma.inTenant(job.organizationId, async (tx) => {
      await tx.receivedInvoice.update({
        where: { id: job.receivedInvoiceId },
        data: { status: 'FAILED', detectedFormat, failureReason: reason },
      });
      await tx.document.updateMany({
        where: { receivedInvoiceId: job.receivedInvoiceId, format: 'ORIGINAL' },
        data: { status: 'FAILED', failureReason: reason },
      });
    });
    await this.events.emit('invoice.received', job.organizationId, {
      receivedInvoiceId: job.receivedInvoiceId,
      status: 'FAILED',
    });
  }
}
