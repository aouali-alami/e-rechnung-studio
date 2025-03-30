import type { Actor } from '@erechnung/core';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Invoice } from '@prisma/client';
import type { Response } from 'express';
import { ArchiveExportService } from '../archive/archive-export.service';
import { CurrentActor, Public, Roles, WRITERS } from '../auth/decorators';
import { ApiThrottlerGuard } from '../common/api-throttler.guard';
import { BadInputError } from '../common/errors';
import { isoDate, toIsoDate } from '../common/dates';
import { IdempotencyInterceptor } from '../common/idempotency.interceptor';
import { CustomersService } from '../customers/customers.service';
import { DocumentsService } from '../documents/documents.service';
import { InvoicesService } from '../invoices/invoices.service';
import { MAX_UPLOAD_BYTES, ReceivedService } from '../received/received.service';
import { ValidationService } from '../validation/validation.service';
import { CustomerDto, InvoiceDraftDto, InvoiceView } from './dto';

type UploadedFileData = { buffer: Buffer; originalname: string };

const IDEMPOTENCY_HEADER = {
  name: 'Idempotency-Key',
  required: false,
  description:
    'Makes a POST safe to retry: the first response is replayed for the same key and body',
};
const UPLOAD = FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES } });
const FILE_BODY = {
  schema: {
    type: 'object',
    properties: { file: { type: 'string', format: 'binary' } },
    required: ['file'],
  },
};

function setFileHeaders(
  res: Response,
  file: { fileName: string; mimeType: string; sha256: string },
) {
  res.setHeader('Content-Type', file.mimeType);
  res.setHeader('Content-Disposition', `attachment; filename="${file.fileName.replace(/"/g, '')}"`);
  res.setHeader('X-Content-SHA256', file.sha256);
}

/**
 * REST API for integrations (shops, ERPs, n8n). Authenticated with organization API keys
 * (`Authorization: Bearer ers_live_…`) or a user JWT. Thin layer over the same services
 * that GraphQL uses.
 */
@ApiTags('invoices')
@ApiBearerAuth()
@UseGuards(ApiThrottlerGuard)
@Throttle({ default: { limit: 120, ttl: 60_000 } })
@UseInterceptors(IdempotencyInterceptor)
@Controller('v1')
export class V1Controller {
  constructor(
    private readonly invoices: InvoicesService,
    private readonly customers: CustomersService,
    private readonly documents: DocumentsService,
    private readonly received: ReceivedService,
    private readonly validation: ValidationService,
    private readonly archive: ArchiveExportService,
  ) {}

  private async view(actor: Actor, invoice: Invoice): Promise<InvoiceView> {
    const [{ invoice: canonical, issues }, documents] = await Promise.all([
      this.invoices.canonical(actor.organizationId, invoice),
      this.documents.forInvoice(actor, invoice.id),
    ]);
    const amount = (cents: bigint) => ({ amount: Number(cents), currency: invoice.currency });
    return {
      id: invoice.id,
      number: invoice.number,
      status: invoice.status,
      type: invoice.type,
      issueDate: isoDate(invoice.issueDate),
      dueDate: toIsoDate(invoice.dueDate),
      customerId: invoice.customerId,
      buyerReference: invoice.buyerReference,
      totalWithoutVat: amount(invoice.netCents),
      vatTotal: amount(invoice.vatCents),
      totalWithVat: amount(invoice.grossCents),
      amountDue: amount(invoice.dueCents),
      documents: documents.map((document) => ({
        id: document.id,
        format: document.format,
        status: document.status,
        sha256: document.sha256,
        failureReason: document.failureReason,
      })),
      ...(invoice.status === 'DRAFT' && {
        issues: issues.map((issue) => ({
          ruleId: issue.ruleId,
          field: issue.field,
          message: issue.message.en,
        })),
      }),
      canonical,
    };
  }

  // ------------------------------------------------------------------ invoices

  @Get('invoices')
  @ApiOperation({ summary: 'List invoices (cursor pagination)' })
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({ name: 'first', required: false })
  @ApiQuery({ name: 'after', required: false })
  async listInvoices(
    @CurrentActor() actor: Actor,
    @Query('status') status?: Invoice['status'],
    @Query('first') first?: string,
    @Query('after') after?: string,
  ) {
    const page = await this.invoices.list(
      actor,
      { status },
      first ? Number(first) : undefined,
      after,
    );
    return {
      items: page.nodes.map((invoice) => ({
        id: invoice.id,
        number: invoice.number,
        status: invoice.status,
        type: invoice.type,
        issueDate: toIsoDate(invoice.issueDate),
        totalWithVat: { amount: Number(invoice.grossCents), currency: invoice.currency },
      })),
      pageInfo: { hasNextPage: page.hasNextPage, endCursor: page.endCursor },
      totalCount: page.totalCount,
    };
  }

  @Post('invoices')
  @Roles(...WRITERS)
  @ApiOperation({ summary: 'Create a draft invoice' })
  @ApiHeader(IDEMPOTENCY_HEADER)
  @ApiBody({ type: InvoiceDraftDto })
  @ApiOkResponse({ type: InvoiceView })
  async createInvoice(@CurrentActor() actor: Actor, @Body() body: unknown) {
    return this.view(actor, await this.invoices.createDraft(actor, body));
  }

  @Get('invoices/:id')
  @ApiOperation({ summary: 'Get an invoice with totals, documents and the canonical data' })
  @ApiOkResponse({ type: InvoiceView })
  async getInvoice(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.view(actor, await this.invoices.get(actor, id));
  }

  @Put('invoices/:id')
  @Roles(...WRITERS)
  @ApiOperation({ summary: 'Replace a draft invoice' })
  @ApiBody({ type: InvoiceDraftDto })
  async updateInvoice(
    @CurrentActor() actor: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return this.view(actor, await this.invoices.updateDraft(actor, id, body));
  }

  @Delete('invoices/:id')
  @Roles(...WRITERS)
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a draft (finalized invoices cannot be deleted)' })
  async deleteInvoice(
    @CurrentActor() actor: Actor,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.invoices.deleteDraft(actor, id);
  }

  @Post('invoices/:id/finalize')
  @Roles(...WRITERS)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Validate, assign the number, lock and queue XRechnung/ZUGFeRD generation',
  })
  @ApiHeader(IDEMPOTENCY_HEADER)
  @ApiOkResponse({ type: InvoiceView })
  async finalize(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.view(actor, await this.invoices.finalize(actor, id));
  }

  @Post('invoices/:id/send')
  @Roles(...WRITERS)
  @HttpCode(200)
  @ApiOperation({ summary: 'Mark a finalized invoice as sent' })
  async markSent(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.view(actor, await this.invoices.markSent(actor, id));
  }

  @Post('invoices/:id/pay')
  @Roles(...WRITERS)
  @HttpCode(200)
  @ApiOperation({ summary: 'Mark an invoice as paid' })
  async markPaid(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.view(actor, await this.invoices.markPaid(actor, id));
  }

  @Post('invoices/:id/credit-note')
  @Roles(...WRITERS)
  @ApiOperation({
    summary: 'Create a draft credit note (type code 381) that references the invoice (BT-25)',
  })
  @ApiHeader(IDEMPOTENCY_HEADER)
  @ApiOkResponse({ type: InvoiceView })
  async creditNote(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.view(actor, await this.invoices.createCreditNote(actor, id));
  }

  @Get('invoices/:id/export')
  @ApiOperation({ summary: 'Download a generated document' })
  @ApiQuery({ name: 'format', enum: ['xrechnung-ubl', 'xrechnung-cii', 'zugferd', 'pdf'] })
  @ApiProduces('application/xml', 'application/pdf')
  async export(
    @CurrentActor() actor: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('format') format: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const file = await this.documents.export(actor, id, format);
    setFileHeaders(res, file);
    res.setHeader('X-Validation-Status', file.validationStatus);
    return new StreamableFile(file.body);
  }

  // ------------------------------------------------------------------ customers

  @Get('customers')
  @ApiTags('customers')
  @ApiQuery({ name: 'search', required: false })
  async listCustomers(
    @CurrentActor() actor: Actor,
    @Query('search') search?: string,
    @Query('after') after?: string,
  ) {
    const page = await this.customers.list(actor, search, 100, after);
    return {
      items: page.nodes,
      pageInfo: { hasNextPage: page.hasNextPage, endCursor: page.endCursor },
      totalCount: page.totalCount,
    };
  }

  @Post('customers')
  @ApiTags('customers')
  @Roles(...WRITERS)
  @ApiHeader(IDEMPOTENCY_HEADER)
  @ApiBody({ type: CustomerDto })
  createCustomer(@CurrentActor() actor: Actor, @Body() body: unknown) {
    return this.customers.create(actor, body);
  }

  // ------------------------------------------------------------------ received invoices

  @Post('received')
  @ApiTags('received')
  @Roles(...WRITERS)
  @UseInterceptors(UPLOAD)
  @ApiConsumes('multipart/form-data')
  @ApiBody(FILE_BODY)
  @ApiHeader(IDEMPOTENCY_HEADER)
  @ApiOperation({ summary: 'Upload a received e-invoice (XRechnung UBL/CII XML or ZUGFeRD PDF)' })
  async receive(@CurrentActor() actor: Actor, @UploadedFile() file?: UploadedFileData) {
    if (!file) throw new BadInputError('Send the invoice as multipart field "file"');
    const received = await this.received.receive(
      actor,
      file,
      actor.type === 'API_KEY' ? 'API' : 'UPLOAD',
    );
    return {
      id: received.id,
      status: received.status,
      syntax: received.syntax,
      receivedAt: received.receivedAt,
    };
  }

  @Get('received/:id')
  @ApiTags('received')
  @ApiOperation({ summary: 'Parsed data of a received invoice' })
  async getReceived(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    const received = await this.received.get(actor, id);
    return {
      id: received.id,
      status: received.status,
      syntax: received.syntax,
      supplierName: received.supplierName,
      invoiceNumber: received.invoiceNumber,
      issueDate: toIsoDate(received.issueDate),
      dueDate: toIsoDate(received.dueDate),
      currency: received.currency,
      totalWithVat: received.grossCents === null ? null : Number(received.grossCents),
      amountDue: received.dueCents === null ? null : Number(received.dueCents),
      iban: actor.role === 'VIEWER' ? null : received.iban,
      failureReason: received.failureReason,
      receivedAt: received.receivedAt,
      parsed: received.parsed,
    };
  }

  @Get('received/:id/file')
  @ApiTags('received')
  @ApiOperation({ summary: 'The original file, byte for byte as received' })
  async receivedFile(
    @CurrentActor() actor: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const file = await this.received.originalFile(actor, id);
    setFileHeaders(res, file);
    return new StreamableFile(file.body);
  }

  // ------------------------------------------------------------------ validation and archive

  @Post('validate')
  @ApiTags('validation')
  @HttpCode(200)
  @UseInterceptors(UPLOAD)
  @ApiConsumes('multipart/form-data')
  @ApiBody(FILE_BODY)
  @ApiOperation({
    summary:
      'Validate a file with the official KoSIT validator (and veraPDF for PDFs) without storing it',
  })
  async validate(@UploadedFile() file?: UploadedFileData) {
    if (!file) throw new BadInputError('Send the file as multipart field "file"');
    return this.validation.validateFile(file.buffer);
  }

  @Get('archive/verify')
  @ApiTags('archive')
  @ApiQuery({
    name: 'checkContent',
    required: false,
    description: 'Also re-hash every stored file',
  })
  @ApiOperation({ summary: 'Verify the archive hash chain' })
  verifyArchive(@CurrentActor() actor: Actor, @Query('checkContent') checkContent?: string) {
    return this.archive.verify(actor, checkContent === 'true');
  }

  @Get('archive/export')
  @ApiTags('archive')
  @Roles(...WRITERS)
  @ApiQuery({ name: 'year', example: 2026 })
  @ApiProduces('application/zip')
  @ApiOperation({ summary: 'ZIP with all documents of a year, a JSON index and the audit log' })
  async exportArchive(
    @CurrentActor() actor: Actor,
    @Query('year') year: string,
    @Res() res: Response,
  ): Promise<void> {
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="archiv-${Number(year)}.zip"`);
    await this.archive.exportYear(actor, Number(year), res);
  }

  // ------------------------------------------------------------------ signed downloads

  @Public()
  @Get('documents/:id/download')
  @ApiTags('documents')
  @ApiOperation({
    summary: 'Download via the short-lived signed URL from GraphQL `Document.downloadUrl`',
  })
  async download(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('token') token: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const file = await this.documents.downloadWithToken(id, token ?? '');
    setFileHeaders(res, file);
    return new StreamableFile(file.body);
  }
}
