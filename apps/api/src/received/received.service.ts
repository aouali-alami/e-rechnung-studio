import {
  type Actor,
  ArchiveService,
  AuditService,
  OUTBOX_TYPES,
  PrismaService,
  StorageService,
} from '@erechnung/core';
import { detectFormat } from '@erechnung/einvoice';
import { Injectable } from '@nestjs/common';
import type { Prisma, ReceivedInvoice, ReceiveSource } from '@prisma/client';
import { afterCursor, clampFirst, type Page, toPage } from '../common/cursor';
import { BadInputError, ForbiddenError, NotFoundError } from '../common/errors';

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

export interface UploadedFile {
  buffer: Buffer;
  originalname: string;
}

export interface ReceivedFilter {
  status?: string | null;
  search?: string | null;
}

@Injectable()
export class ReceivedService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly archive: ArchiveService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Stores the original file unchanged, archives it with its hash, and queues parsing.
   * The format is detected from the content, never from the file name.
   */
  async receive(actor: Actor, file: UploadedFile, source: ReceiveSource): Promise<ReceivedInvoice> {
    if (actor.role === 'VIEWER') throw new ForbiddenError();
    if (file.buffer.length === 0) throw new BadInputError('The file is empty');
    if (file.buffer.length > MAX_UPLOAD_BYTES)
      throw new BadInputError('The file is larger than 15 MB');
    const syntax = detectFormat(new Uint8Array(file.buffer));
    if (syntax === 'UNKNOWN') {
      throw new BadInputError('This is neither an XRechnung (UBL/CII) XML file nor a PDF');
    }
    const mimeType = syntax === 'PDF' ? 'application/pdf' : 'application/xml';
    const stored = await this.storage.put(actor.organizationId, file.buffer, mimeType);
    const fileName = file.originalname.replace(/[^\w.\- äöüÄÖÜß]/g, '_').slice(0, 200) || 'invoice';

    return this.prisma.inTenant(actor.organizationId, async (tx) => {
      const received = await tx.receivedInvoice.create({
        data: {
          organizationId: actor.organizationId,
          source,
          status: 'QUEUED',
          syntax,
          detectedFormat:
            syntax === 'PDF' ? null : syntax === 'CII' ? 'XRECHNUNG_CII' : 'XRECHNUNG_UBL',
          originalFileName: fileName,
          createdById: actor.type === 'USER' ? actor.id : null,
        },
      });
      const document = await tx.document.create({
        data: {
          organizationId: actor.organizationId,
          receivedInvoiceId: received.id,
          format: 'ORIGINAL',
          status: 'QUEUED',
          storageKey: stored.key,
          sha256: stored.sha256,
          size: stored.size,
          mimeType,
          fileName,
        },
      });
      await this.archive.append(tx, actor.organizationId, {
        kind: 'RECEIVED_DOCUMENT',
        documentId: document.id,
        receivedInvoiceId: received.id,
        fileName,
        storageKey: stored.key,
        mimeType,
        size: stored.size,
        sha256: stored.sha256,
      });
      await tx.outboxEvent.create({
        data: {
          organizationId: actor.organizationId,
          type: OUTBOX_TYPES.parseReceived,
          payload: { receivedInvoiceId: received.id },
        },
      });
      await this.audit.record(
        actor,
        'receive',
        'received_invoice',
        received.id,
        { fileName, syntax, source, sha256: stored.sha256 },
        tx,
      );
      return received;
    });
  }

  async list(
    actor: Actor,
    filter: ReceivedFilter = {},
    first?: number | null,
    after?: string | null,
  ): Promise<Page<ReceivedInvoice & { createdAt: Date }>> {
    const take = clampFirst(first);
    const search = filter.search?.trim();
    const where: Prisma.ReceivedInvoiceWhereInput = {
      organizationId: actor.organizationId,
      ...(filter.status && { status: filter.status as ReceivedInvoice['status'] }),
      ...(search && {
        OR: [
          { supplierName: { contains: search, mode: 'insensitive' } },
          { invoiceNumber: { contains: search, mode: 'insensitive' } },
          { originalFileName: { contains: search, mode: 'insensitive' } },
        ],
      }),
    };
    const db = this.prisma.tenant(actor.organizationId);
    const [rows, total] = await Promise.all([
      db.receivedInvoice.findMany({
        where: { AND: [where, afterCursor(after, 'receivedAt')] },
        orderBy: [{ receivedAt: 'desc' }, { id: 'desc' }],
        take: take + 1,
      }),
      db.receivedInvoice.count({ where }),
    ]);
    return toPage(
      rows.map((row) => ({ ...row, createdAt: row.receivedAt })),
      take,
      total,
    );
  }

  async get(actor: Actor, id: string): Promise<ReceivedInvoice> {
    const received = await this.prisma
      .tenant(actor.organizationId)
      .receivedInvoice.findUnique({ where: { id } });
    if (!received) throw new NotFoundError('Received invoice', id);
    await this.audit.record(actor, 'view', 'received_invoice', id);
    return received;
  }

  async originalFile(actor: Actor, id: string) {
    const document = await this.prisma
      .tenant(actor.organizationId)
      .document.findFirst({ where: { receivedInvoiceId: id, format: 'ORIGINAL' } });
    if (!document?.storageKey) throw new NotFoundError('Original file of received invoice', id);
    await this.audit.record(actor, 'download', 'received_invoice', id);
    return {
      body: await this.storage.get(document.storageKey),
      fileName: document.fileName ?? 'invoice',
      mimeType: document.mimeType ?? 'application/octet-stream',
      sha256: document.sha256 ?? '',
      documentId: document.id,
    };
  }
}
