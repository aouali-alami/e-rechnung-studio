import {
  type Actor,
  AuditService,
  ENV,
  type Env,
  PrismaService,
  StorageService,
} from '@erechnung/core';
import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Document, DocumentFormat } from '@prisma/client';
import { ConflictError, NotFoundError, UnauthorizedError } from '../common/errors';

export const EXPORT_FORMATS: Record<string, DocumentFormat> = {
  'xrechnung-ubl': 'XRECHNUNG_UBL',
  'xrechnung-cii': 'XRECHNUNG_CII',
  zugferd: 'ZUGFERD',
  pdf: 'PDF',
};

const DOWNLOAD_TOKEN_SECONDS = 5 * 60;

export interface DownloadableFile {
  body: Buffer;
  fileName: string;
  mimeType: string;
  sha256: string;
  validationStatus: string;
}

@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
    private readonly jwt: JwtService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async forInvoice(actor: Actor, invoiceId: string): Promise<Document[]> {
    return this.prisma
      .tenant(actor.organizationId)
      .document.findMany({ where: { invoiceId }, orderBy: { format: 'asc' } });
  }

  /** Short-lived signed URL to the REST download endpoint (GraphQL never carries file content). */
  async downloadUrl(organizationId: string, documentId: string): Promise<string> {
    const token = await this.jwt.signAsync(
      { org: organizationId, doc: documentId },
      { secret: this.env.DOWNLOAD_TOKEN_SECRET, expiresIn: DOWNLOAD_TOKEN_SECONDS },
    );
    return `${this.env.PUBLIC_API_URL}/v1/documents/${documentId}/download?token=${encodeURIComponent(token)}`;
  }

  async downloadWithToken(documentId: string, token: string): Promise<DownloadableFile> {
    let payload: { org: string; doc: string };
    try {
      payload = await this.jwt.verifyAsync(token, { secret: this.env.DOWNLOAD_TOKEN_SECRET });
    } catch {
      throw new UnauthorizedError('The download link has expired');
    }
    if (payload.doc !== documentId)
      throw new UnauthorizedError('The download link is not valid for this file');
    const document = await this.prisma
      .tenant(payload.org)
      .document.findUnique({ where: { id: documentId } });
    if (!document) throw new NotFoundError('Document', documentId);
    const file = await this.load(document);
    await this.audit.record(
      {
        type: 'SYSTEM',
        id: null,
        label: 'download-link',
        organizationId: payload.org,
        role: 'VIEWER',
      },
      'download',
      'document',
      documentId,
      { format: document.format },
    );
    return file;
  }

  /** REST export: the stored file of one format; 409 while it is still being generated. */
  async export(actor: Actor, invoiceId: string, formatKey: string): Promise<DownloadableFile> {
    const format = EXPORT_FORMATS[formatKey];
    if (!format) throw new NotFoundError('Format', formatKey);
    const document = await this.prisma
      .tenant(actor.organizationId)
      .document.findUnique({ where: { invoiceId_format: { invoiceId, format } } });
    if (!document) throw new NotFoundError('Document for invoice', invoiceId);
    const file = await this.load(document);
    await this.audit.record(actor, 'export', 'document', document.id, { format, invoiceId });
    return file;
  }

  private async load(document: Document): Promise<DownloadableFile> {
    if (!document.storageKey || !document.sha256 || !document.fileName || !document.mimeType) {
      throw new ConflictError(
        'DOCUMENT_NOT_READY',
        `The document is ${document.status.toLowerCase()}; try again shortly`,
        {
          documentStatus: document.status,
        },
      );
    }
    return {
      body: await this.storage.get(document.storageKey),
      fileName: document.fileName,
      mimeType: document.mimeType,
      sha256: document.sha256,
      validationStatus: document.status,
    };
  }
}
