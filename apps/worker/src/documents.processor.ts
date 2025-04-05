import {
  ArchiveService,
  EventsService,
  KositClient,
  PrismaService,
  renderInvoicePdf,
  StorageService,
  ValidatorUnavailableError,
  VeraPdfClient,
  ZugferdClient,
  type GenerateDocumentJob,
  type ValidateDocumentJob,
  QueueService,
  SidecarUnavailableError,
} from '@erechnung/core';
import {
  explainIssue,
  type Invoice as CanonicalInvoice,
  type ValidationIssue,
  type ValidationResult,
  toCii,
  toUbl,
} from '@erechnung/einvoice';
import { Injectable, Logger } from '@nestjs/common';
import type { Document, DocumentFormat, Prisma, ProcessingStatus } from '@prisma/client';

export interface GeneratedFile {
  body: Buffer;
  mimeType: string;
  fileName: string;
}

const safeName = (number: string) => number.replace(/[^\w.-]+/g, '_');

/** A failure that retrying will not fix; the document becomes FAILED immediately. */
export class PermanentError extends Error {}

/**
 * Generation and validation of the documents of a finalized invoice. Both steps are
 * idempotent: a generated document is stored and archived once, and validating it
 * again only replaces the report.
 */
@Injectable()
export class DocumentsProcessor {
  private readonly logger = new Logger(DocumentsProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly archive: ArchiveService,
    private readonly events: EventsService,
    private readonly queues: QueueService,
    private readonly kosit: KositClient,
    private readonly zugferd: ZugferdClient,
    private readonly verapdf: VeraPdfClient,
  ) {}

  async render(
    invoice: CanonicalInvoice,
    format: DocumentFormat,
    logo?: Buffer,
  ): Promise<GeneratedFile> {
    const number = safeName(invoice.number);
    switch (format) {
      case 'XRECHNUNG_UBL':
        return {
          body: Buffer.from(toUbl(invoice)),
          mimeType: 'application/xml',
          fileName: `${number}_xrechnung_ubl.xml`,
        };
      case 'XRECHNUNG_CII':
        return {
          body: Buffer.from(toCii(invoice)),
          mimeType: 'application/xml',
          fileName: `${number}_xrechnung_cii.xml`,
        };
      case 'PDF':
        return {
          body: await renderInvoicePdf(invoice, { logo }),
          mimeType: 'application/pdf',
          fileName: `${number}.pdf`,
        };
      case 'ZUGFERD': {
        const visual = await renderInvoicePdf(invoice, { logo, embeddedData: true });
        return {
          body: await this.zugferd.combine(visual, toCii(invoice)),
          mimeType: 'application/pdf',
          fileName: `${number}_zugferd.pdf`,
        };
      }
      default:
        throw new PermanentError(`Format ${format} is not generated`);
    }
  }

  async generate(job: GenerateDocumentJob): Promise<void> {
    const db = this.prisma.tenant(job.organizationId);
    const document = await db.document.findUnique({
      where: { invoiceId_format: { invoiceId: job.invoiceId, format: job.format } },
    });
    if (!document) throw new PermanentError('Document row missing');
    if (document.sha256 && document.storageKey) {
      // Already generated and archived: only (re)validate.
      await this.queues.validateDocument(
        { organizationId: job.organizationId, documentId: document.id },
        document.attempts + 1,
      );
      return;
    }
    await this.setStatus(document, 'PROCESSING', { attempts: { increment: 1 } });

    const invoice = await db.invoice.findUnique({ where: { id: job.invoiceId } });
    if (!invoice?.snapshot) throw new PermanentError('Invoice is not finalized');
    const organization = await db.organization.findUnique({ where: { id: job.organizationId } });
    const logo = organization?.logoKey
      ? await this.storage.get(organization.logoKey).catch(() => undefined)
      : undefined;
    const canonical = invoice.snapshot as unknown as CanonicalInvoice;
    const file = await this.render(canonical, job.format, logo);
    const stored = await this.storage.put(job.organizationId, file.body, file.mimeType);

    const updated = await this.prisma.inTenant(job.organizationId, async (tx) => {
      const fresh = await tx.document.findUniqueOrThrow({ where: { id: document.id } });
      if (fresh.sha256) return fresh; // a concurrent attempt was faster
      await this.archive.append(tx, job.organizationId, {
        kind: 'ISSUED_DOCUMENT',
        documentId: document.id,
        invoiceNumber: canonical.number,
        fileName: file.fileName,
        storageKey: stored.key,
        mimeType: file.mimeType,
        size: stored.size,
        sha256: stored.sha256,
      });
      return tx.document.update({
        where: { id: document.id },
        data: {
          storageKey: stored.key,
          sha256: stored.sha256,
          size: stored.size,
          mimeType: file.mimeType,
          fileName: file.fileName,
          failureReason: null,
        },
      });
    });
    await this.queues.validateDocument(
      { organizationId: job.organizationId, documentId: updated.id },
      updated.attempts,
    );
  }

  async validate(job: ValidateDocumentJob): Promise<void> {
    const db = this.prisma.tenant(job.organizationId);
    const document = await db.document.findUnique({ where: { id: job.documentId } });
    if (!document?.storageKey) throw new PermanentError('Document has no stored file');
    await this.setStatus(document, 'PROCESSING');
    const body = await this.storage.get(document.storageKey);

    const { result, pdfA } = await this.check(document, body);
    const issues = { errors: [...result.errors], warnings: [...result.warnings] };
    if (pdfA && !pdfA.compliant) {
      for (const rule of pdfA.failedRules) {
        const ruleId = `PDF/A-3 ${rule.clause}-${rule.test}`;
        issues.errors.push({
          ruleId,
          severity: 'ERROR',
          message: {
            en: `The PDF does not conform to PDF/A-3: ${rule.description}`,
            de: `Die PDF-Datei entspricht nicht PDF/A-3: ${rule.description}`,
          },
          technicalMessage: rule.description,
        });
      }
    }
    const valid = result.valid && (pdfA?.compliant ?? true);
    await this.prisma.inTenant(job.organizationId, async (tx) => {
      const data = {
        valid,
        scenario: result.scenario ?? null,
        errors: issues.errors as unknown as Prisma.InputJsonArray,
        warnings: issues.warnings as unknown as Prisma.InputJsonArray,
        validatorVersion: result.validatorVersion ?? null,
      };
      await tx.validationReport.upsert({
        where: { documentId: document.id },
        create: { organizationId: job.organizationId, documentId: document.id, ...data },
        update: data,
      });
      await tx.document.update({
        where: { id: document.id },
        data: {
          status: valid ? 'VALID' : 'INVALID',
          failureReason: valid ? null : `${issues.errors.length} validation error(s)`,
        },
      });
      if (document.receivedInvoiceId) {
        await tx.receivedInvoice.update({
          where: { id: document.receivedInvoiceId },
          data: { status: valid ? 'VALID' : 'INVALID' },
        });
      }
    });
    await this.announce(document, valid ? 'VALID' : 'INVALID', issues.errors.length);
  }

  /** Runs the checks that apply to the format; network problems are retried by BullMQ. */
  private async check(
    document: Document,
    body: Buffer,
  ): Promise<{
    result: ValidationResult;
    pdfA: Awaited<ReturnType<VeraPdfClient['validate']>> | null;
  }> {
    const isPdf = document.mimeType === 'application/pdf';
    if (!isPdf) {
      return { result: await this.kosit.validate(body), pdfA: null };
    }
    const embedded = await this.zugferd.extract(body);
    // Issued PDFs are checked for PDF/A-3; received PDFs only for their embedded data.
    const pdfA = document.format === 'ORIGINAL' ? null : await this.verapdf.validate(body, '3b');
    if (document.format === 'PDF') {
      return { result: { valid: true, errors: [], warnings: [], infos: [] }, pdfA };
    }
    if (!embedded) {
      const explanation = explainIssue(
        'NO_EMBEDDED_XML',
        'The PDF contains no embedded invoice XML',
      );
      const missing: ValidationIssue = {
        ruleId: 'NO_EMBEDDED_XML',
        severity: 'ERROR',
        message: {
          en: 'The PDF contains no structured invoice data (no ZUGFeRD/Factur-X XML attached).',
          de: 'Die PDF-Datei enthält keine strukturierten Rechnungsdaten (kein ZUGFeRD-/Factur-X-XML eingebettet).',
        },
        technicalMessage: explanation.message.en,
      };
      return { result: { valid: false, errors: [missing], warnings: [], infos: [] }, pdfA };
    }
    return { result: await this.kosit.validate(embedded), pdfA };
  }

  /** Called by the worker after the last retry failed. */
  async markFailed(organizationId: string, documentId: string, reason: string): Promise<void> {
    const document = await this.prisma
      .tenant(organizationId)
      .document.findUnique({ where: { id: documentId } });
    if (!document) return;
    await this.setStatus(document, 'FAILED', { failureReason: reason.slice(0, 500) });
    if (document.receivedInvoiceId) {
      await this.prisma.tenant(organizationId).receivedInvoice.update({
        where: { id: document.receivedInvoiceId },
        data: { status: 'FAILED', failureReason: reason.slice(0, 500) },
      });
    }
    await this.announce(document, 'FAILED', 0);
  }

  async markFailedByInvoice(
    organizationId: string,
    invoiceId: string,
    format: DocumentFormat,
    reason: string,
  ): Promise<void> {
    const document = await this.prisma
      .tenant(organizationId)
      .document.findUnique({ where: { invoiceId_format: { invoiceId, format } } });
    if (document) await this.markFailed(organizationId, document.id, reason);
  }

  static isRetryable(error: unknown): boolean {
    // Validator or sidecar outages and unexpected errors are retried; a PermanentError is not.
    return error instanceof ValidatorUnavailableError || error instanceof SidecarUnavailableError
      ? true
      : !(error instanceof PermanentError);
  }

  private async setStatus(
    document: Document,
    status: ProcessingStatus,
    extra: Prisma.DocumentUpdateInput = {},
  ): Promise<void> {
    await this.prisma
      .tenant(document.organizationId)
      .document.update({ where: { id: document.id }, data: { status, ...extra } });
    await this.announce(document, status, 0);
  }

  private async announce(
    document: Document,
    status: ProcessingStatus,
    errorCount: number,
  ): Promise<void> {
    const data = {
      documentId: document.id,
      invoiceId: document.invoiceId,
      receivedInvoiceId: document.receivedInvoiceId,
      format: document.format,
      status,
    };
    try {
      if (['VALID', 'INVALID', 'FAILED'].includes(status) || status === 'PROCESSING') {
        if (status === 'PROCESSING') {
          // Live progress for the UI only; webhooks get the final result.
          await this.events.publishOnly('document.processed', document.organizationId, data);
        } else {
          await this.events.emit(
            'document.processed',
            document.organizationId,
            data,
            `${document.id}_${status}_${Date.now()}`,
          );
          if (status === 'INVALID') {
            await this.events.emit('validation.failed', document.organizationId, {
              ...data,
              errorCount,
            });
          }
          if (document.receivedInvoiceId) {
            await this.events.emit('invoice.received', document.organizationId, {
              receivedInvoiceId: document.receivedInvoiceId,
              status,
            });
          }
        }
      }
    } catch (error) {
      this.logger.warn(`could not publish event: ${(error as Error).message}`);
    }
  }
}
