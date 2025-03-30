import {
  type Actor,
  AuditService,
  centsToBigInt,
  EventsService,
  OUTBOX_TYPES,
  PrismaService,
  type Tx,
} from '@erechnung/core';
import {
  CalculationError,
  calculateInvoice,
  type Invoice as CanonicalInvoice,
  prevalidate,
  type ValidationIssue,
} from '@erechnung/einvoice';
import {
  formatInvoiceNumber,
  type InvoiceDraftInput,
  invoiceDraftSchema,
  numberingPeriod,
} from '@erechnung/shared';
import { Injectable } from '@nestjs/common';
import {
  type DocumentFormat,
  type Invoice,
  InvoiceStatus,
  type InvoiceType,
  Prisma,
} from '@prisma/client';
import { addDays, fromIsoDate, parseIsoDate, toIsoDate, todayIso } from '../common/dates';
import { afterCursor, clampFirst, type Page, toPage } from '../common/cursor';
import {
  BadInputError,
  ForbiddenError,
  InvoiceNotEditableError,
  InvoiceValidationError,
  NotFoundError,
  NumberingConflictError,
} from '../common/errors';
import { parseInput } from '../common/zod';
import { type MapperInput, toCanonicalDraft } from './invoice-mapper';

export const GENERATED_FORMATS: DocumentFormat[] = [
  'XRECHNUNG_UBL',
  'XRECHNUNG_CII',
  'ZUGFERD',
  'PDF',
];

export interface InvoiceFilter {
  status?: InvoiceStatus | null;
  type?: InvoiceType | null;
  customerId?: string | null;
  issuedFrom?: string | null;
  issuedTo?: string | null;
  search?: string | null;
}

export type CanonicalResult =
  | { invoice: CanonicalInvoice; issues: ValidationIssue[] }
  | { invoice: null; issues: ValidationIssue[] };

const writeRoles = new Set(['OWNER', 'ACCOUNTANT']);

@Injectable()
export class InvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly events: EventsService,
  ) {}

  private assertWriter(actor: Actor): void {
    if (!writeRoles.has(actor.role)) throw new ForbiddenError();
  }

  async list(
    actor: Actor,
    filter: InvoiceFilter = {},
    first?: number | null,
    after?: string | null,
  ): Promise<Page<Invoice>> {
    const take = clampFirst(first);
    const search = filter.search?.trim();
    const where: Prisma.InvoiceWhereInput = {
      organizationId: actor.organizationId,
      ...(filter.status && { status: filter.status }),
      ...(filter.type && { type: filter.type }),
      ...(filter.customerId && { customerId: filter.customerId }),
      ...((filter.issuedFrom || filter.issuedTo) && {
        issueDate: {
          ...(filter.issuedFrom && { gte: parseIsoDate(filter.issuedFrom) }),
          ...(filter.issuedTo && { lte: parseIsoDate(filter.issuedTo) }),
        },
      }),
      ...(search && {
        OR: [
          { number: { contains: search, mode: 'insensitive' } },
          { customer: { name: { contains: search, mode: 'insensitive' } } },
          { buyerReference: { contains: search, mode: 'insensitive' } },
        ],
      }),
    };
    const db = this.prisma.tenant(actor.organizationId);
    const [rows, totalCount] = await Promise.all([
      db.invoice.findMany({
        where: { AND: [where, afterCursor(after)] },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: take + 1,
      }),
      db.invoice.count({ where }),
    ]);
    return toPage(rows, take, totalCount);
  }

  async get(actor: Actor, id: string): Promise<Invoice> {
    const invoice = await this.prisma
      .tenant(actor.organizationId)
      .invoice.findUnique({ where: { id } });
    if (!invoice) throw new NotFoundError('Invoice', id);
    return invoice;
  }

  /**
   * The canonical EN 16931 invoice: the frozen snapshot for finalized invoices,
   * otherwise calculated from the current draft data.
   */
  async canonical(organizationId: string, invoice: Invoice, tx?: Tx): Promise<CanonicalResult> {
    if (invoice.snapshot) {
      return { invoice: invoice.snapshot as unknown as CanonicalInvoice, issues: [] };
    }
    const db = tx ?? this.prisma.tenant(organizationId);
    const [organization, customer, lines, original] = await Promise.all([
      db.organization.findUniqueOrThrow({ where: { id: organizationId } }),
      db.customer.findUniqueOrThrow({ where: { id: invoice.customerId } }),
      db.invoiceLine.findMany({ where: { invoiceId: invoice.id }, orderBy: { position: 'asc' } }),
      invoice.originalInvoiceId
        ? db.invoice.findUnique({
            where: { id: invoice.originalInvoiceId },
            select: { number: true, issueDate: true },
          })
        : Promise.resolve(null),
    ]);
    return this.computeCanonical({ organization, customer, invoice, lines, original });
  }

  /** Pure calculation from already loaded rows (used by the batched GraphQL loader). */
  computeCanonical(input: MapperInput): CanonicalResult {
    if (input.invoice.snapshot) {
      return { invoice: input.invoice.snapshot as unknown as CanonicalInvoice, issues: [] };
    }
    try {
      const canonical = calculateInvoice(toCanonicalDraft(input));
      return { invoice: canonical, issues: prevalidate(canonical) };
    } catch (error) {
      if (error instanceof CalculationError) {
        const message = { en: error.message, de: error.message };
        return {
          invoice: null,
          issues: [
            {
              ruleId: 'CALCULATION',
              severity: 'ERROR',
              field: error.path,
              message,
              technicalMessage: error.message,
            },
          ],
        };
      }
      throw error;
    }
  }

  async createDraft(
    actor: Actor,
    raw: unknown,
    type: InvoiceType = 'INVOICE',
    originalInvoiceId?: string,
  ): Promise<Invoice> {
    this.assertWriter(actor);
    const input = parseInput(invoiceDraftSchema, raw);
    const invoice = await this.prisma.inTenant(actor.organizationId, async (tx) => {
      const [organization, customer] = await Promise.all([
        tx.organization.findUniqueOrThrow({ where: { id: actor.organizationId } }),
        tx.customer.findUnique({ where: { id: input.customerId } }),
      ]);
      if (!customer)
        throw new BadInputError('Customer not found', [
          { path: 'customerId', message: 'Choose a customer' },
        ]);
      const terms = customer.paymentTermsDays ?? organization.paymentTermsDays;
      const created = await tx.invoice.create({
        data: {
          organizationId: actor.organizationId,
          type,
          originalInvoiceId: originalInvoiceId ?? null,
          createdById: actor.type === 'USER' ? actor.id : null,
          ...this.headerData(input),
          dueDate: fromIsoDate(input.dueDate ?? addDays(input.issueDate, terms)),
          buyerReference: input.buyerReference ?? customer.buyerReference,
        },
      });
      await this.replaceLines(tx, actor.organizationId, created.id, input);
      const withTotals = await this.storeTotals(tx, actor.organizationId, created.id);
      await this.audit.record(actor, 'create', 'invoice', created.id, { type }, tx);
      return withTotals;
    });
    return invoice;
  }

  async updateDraft(actor: Actor, id: string, raw: unknown): Promise<Invoice> {
    this.assertWriter(actor);
    const input = parseInput(invoiceDraftSchema, raw);
    return this.prisma.inTenant(actor.organizationId, async (tx) => {
      const current = await this.lockInvoice(tx, id);
      if (current.status !== 'DRAFT') throw new InvoiceNotEditableError(current.status);
      if (
        !(await tx.customer.findUnique({ where: { id: input.customerId }, select: { id: true } }))
      ) {
        throw new BadInputError('Customer not found', [
          { path: 'customerId', message: 'Choose a customer' },
        ]);
      }
      await tx.invoice.update({
        where: { id },
        data: { ...this.headerData(input), dueDate: fromIsoDate(input.dueDate) },
      });
      await this.replaceLines(tx, actor.organizationId, id, input);
      const updated = await this.storeTotals(tx, actor.organizationId, id);
      await this.audit.record(actor, 'update', 'invoice', id, {}, tx);
      return updated;
    });
  }

  async deleteDraft(actor: Actor, id: string): Promise<void> {
    this.assertWriter(actor);
    await this.prisma.inTenant(actor.organizationId, async (tx) => {
      const current = await this.lockInvoice(tx, id);
      if (current.status !== 'DRAFT') throw new InvoiceNotEditableError(current.status);
      await tx.invoice.delete({ where: { id } });
      await this.audit.record(actor, 'delete', 'invoice', id, {}, tx);
    });
  }

  /**
   * Finalize: validate the business data, assign the next gapless number, freeze the
   * canonical invoice and queue document generation, all in one transaction. A
   * validation failure consumes no number; the counter row lock makes concurrent
   * finalizes wait for each other, so numbers are unique and consecutive.
   */
  async finalize(actor: Actor, id: string): Promise<Invoice> {
    this.assertWriter(actor);
    let finalized: Invoice;
    try {
      finalized = await this.prisma.inTenant(
        actor.organizationId,
        async (tx) => {
          const draft = await this.lockInvoice(tx, id);
          if (draft.status !== 'DRAFT') throw new InvoiceNotEditableError(draft.status);
          const organization = await tx.organization.findUniqueOrThrow({
            where: { id: actor.organizationId },
          });

          const preview = await this.canonical(actor.organizationId, draft, tx);
          if (!preview.invoice || preview.issues.length > 0)
            throw new InvoiceValidationError(preview.issues);

          const issueYear = draft.issueDate.getUTCFullYear();
          const series = draft.type === 'CREDIT_NOTE' ? 'CREDIT_NOTE' : 'INVOICE';
          const period = numberingPeriod(organization.numberingResetsYearly, issueYear);
          const seq = await this.nextNumber(tx, actor.organizationId, series, period);
          const pattern =
            draft.type === 'CREDIT_NOTE'
              ? organization.creditNoteNumberFormat
              : organization.invoiceNumberFormat;
          const number = formatInvoiceNumber(
            pattern,
            { year: issueYear, month: draft.issueDate.getUTCMonth() + 1 },
            seq,
          );

          // Recalculate with the number so it appears in the payment reference too.
          await tx.invoice.update({ where: { id }, data: { number } });
          const { invoice: canonical } = await this.canonical(
            actor.organizationId,
            { ...draft, number },
            tx,
          );
          if (!canonical) throw new InvoiceValidationError(preview.issues);

          const result = await tx.invoice.update({
            where: { id },
            data: {
              status: 'FINALIZED',
              finalizedAt: new Date(),
              snapshot: canonical as unknown as Prisma.InputJsonObject,
              ...this.totalColumns(canonical),
            },
          });
          await this.cancelOriginalIfFullyCredited(tx, actor, result);
          await tx.document.createMany({
            data: GENERATED_FORMATS.map((format) => ({
              organizationId: actor.organizationId,
              invoiceId: id,
              format,
              status: 'QUEUED' as const,
            })),
          });
          await tx.outboxEvent.create({
            data: {
              organizationId: actor.organizationId,
              type: OUTBOX_TYPES.generateDocuments,
              payload: { invoiceId: id, formats: GENERATED_FORMATS, generation: 1 },
            },
          });
          await this.audit.record(actor, 'finalize', 'invoice', id, { number }, tx);
          return result;
        },
        { timeout: 60_000 },
      );
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new NumberingConflictError(
          String((error.meta?.target as string[] | undefined)?.join(',') ?? ''),
        );
      }
      throw error;
    }
    await this.events.emit('invoice.finalized', actor.organizationId, {
      invoiceId: finalized.id,
      number: finalized.number,
      type: finalized.type,
      grossCents: Number(finalized.grossCents),
      currency: finalized.currency,
    });
    return finalized;
  }

  async markSent(actor: Actor, id: string): Promise<Invoice> {
    return this.transition(actor, id, ['FINALIZED'], 'SENT', { sentAt: new Date() }, 'send');
  }

  async markPaid(actor: Actor, id: string): Promise<Invoice> {
    return this.transition(actor, id, ['FINALIZED', 'SENT'], 'PAID', { paidAt: new Date() }, 'pay');
  }

  /** A credit note (type code 381) is a new draft that references the original (BT-25). */
  async createCreditNote(actor: Actor, originalId: string): Promise<Invoice> {
    this.assertWriter(actor);
    const db = this.prisma.tenant(actor.organizationId);
    const original = await db.invoice.findUnique({
      where: { id: originalId },
      include: { lines: { orderBy: { position: 'asc' } } },
    });
    if (!original) throw new NotFoundError('Invoice', originalId);
    if (
      original.type !== 'INVOICE' ||
      original.status === 'DRAFT' ||
      original.status === 'CANCELLED'
    ) {
      throw new InvoiceNotEditableError(original.status);
    }
    const input: InvoiceDraftInput = {
      customerId: original.customerId,
      issueDate: todayIso(),
      dueDate: todayIso(),
      currency: original.currency,
      buyerReference: original.buyerReference,
      purchaseOrderReference: original.purchaseOrderReference,
      deliveryDate: toIsoDate(original.deliveryDate) ?? null,
      servicePeriodStart: toIsoDate(original.servicePeriodStart) ?? null,
      servicePeriodEnd: toIsoDate(original.servicePeriodEnd) ?? null,
      note: `Gutschrift zu Rechnung ${original.number}`,
      paymentTerms: null,
      lines: original.lines.map((line) => ({
        productId: line.productId,
        name: line.name,
        description: line.description,
        quantity: line.quantity.toFixed(),
        unitCode: line.unitCode,
        unitPrice: line.unitPrice.toFixed(),
        vatCategory: line.vatCategory as InvoiceDraftInput['lines'][number]['vatCategory'],
        vatRate: line.vatRate.toFixed(),
      })),
    };
    return this.createDraft(actor, input, 'CREDIT_NOTE', original.id);
  }

  /** Queues a new generation of all documents (e.g. after a failure). The invoice stays unchanged. */
  async regenerateDocuments(actor: Actor, id: string): Promise<Invoice> {
    this.assertWriter(actor);
    return this.prisma.inTenant(actor.organizationId, async (tx) => {
      const invoice = await tx.invoice.findUnique({ where: { id } });
      if (!invoice) throw new NotFoundError('Invoice', id);
      if (invoice.status === 'DRAFT') throw new InvoiceNotEditableError(invoice.status);
      const documents = await tx.document.findMany({ where: { invoiceId: id } });
      const generation = Math.max(1, ...documents.map((document) => document.attempts)) + 1;
      await tx.document.updateMany({
        where: { invoiceId: id, status: { in: ['FAILED', 'INVALID'] } },
        data: { status: 'QUEUED', failureReason: null },
      });
      await tx.outboxEvent.create({
        data: {
          organizationId: actor.organizationId,
          type: OUTBOX_TYPES.generateDocuments,
          payload: { invoiceId: id, formats: GENERATED_FORMATS, generation },
        },
      });
      await this.audit.record(actor, 'update', 'invoice', id, { regenerate: generation }, tx);
      return invoice;
    });
  }

  private async transition(
    actor: Actor,
    id: string,
    from: InvoiceStatus[],
    to: InvoiceStatus,
    data: Prisma.InvoiceUpdateInput,
    action: 'send' | 'pay',
  ): Promise<Invoice> {
    this.assertWriter(actor);
    return this.prisma.inTenant(actor.organizationId, async (tx) => {
      const invoice = await this.lockInvoice(tx, id);
      if (!from.includes(invoice.status)) throw new InvoiceNotEditableError(invoice.status);
      const updated = await tx.invoice.update({ where: { id }, data: { ...data, status: to } });
      await this.audit.record(actor, action, 'invoice', id, { from: invoice.status, to }, tx);
      return updated;
    });
  }

  /** The original becomes CANCELLED once its finalized credit notes cover its full amount. */
  private async cancelOriginalIfFullyCredited(
    tx: Tx,
    actor: Actor,
    creditNote: Invoice,
  ): Promise<void> {
    if (creditNote.type !== 'CREDIT_NOTE' || !creditNote.originalInvoiceId) return;
    const original = await this.lockInvoice(tx, creditNote.originalInvoiceId);
    // Includes the credit note being finalized, which is already FINALIZED in this transaction.
    const credited = await tx.invoice.aggregate({
      where: { originalInvoiceId: original.id, type: 'CREDIT_NOTE', status: { not: 'DRAFT' } },
      _sum: { grossCents: true },
    });
    if (
      original.status !== 'CANCELLED' &&
      (credited._sum.grossCents ?? 0n) >= original.grossCents
    ) {
      await tx.invoice.update({
        where: { id: original.id },
        data: { status: 'CANCELLED', cancelledAt: new Date() },
      });
      await this.audit.record(
        actor,
        'cancel',
        'invoice',
        original.id,
        { creditNoteId: creditNote.id },
        tx,
      );
    }
  }

  /** Gapless counter: lock the row, increment, return the new value. */
  private async nextNumber(
    tx: Tx,
    organizationId: string,
    series: string,
    period: number,
  ): Promise<number> {
    await tx.$executeRaw`
      INSERT INTO number_counters (organization_id, series, period, value)
      VALUES (${organizationId}::uuid, ${series}, ${period}, 0)
      ON CONFLICT DO NOTHING`;
    const [row] = await tx.$queryRaw<Array<{ value: number }>>`
      SELECT value FROM number_counters
      WHERE organization_id = ${organizationId}::uuid AND series = ${series} AND period = ${period}
      FOR UPDATE`;
    const next = (row?.value ?? 0) + 1;
    await tx.$executeRaw`
      UPDATE number_counters SET value = ${next}
      WHERE organization_id = ${organizationId}::uuid AND series = ${series} AND period = ${period}`;
    return next;
  }

  private async lockInvoice(tx: Tx, id: string): Promise<Invoice> {
    const rows = await tx.$queryRaw<
      Array<{ id: string }>
    >`SELECT id FROM invoices WHERE id = ${id}::uuid FOR UPDATE`;
    if (rows.length === 0) throw new NotFoundError('Invoice', id);
    return tx.invoice.findUniqueOrThrow({ where: { id } });
  }

  private headerData(input: InvoiceDraftInput) {
    return {
      customerId: input.customerId,
      issueDate: parseIsoDate(input.issueDate),
      deliveryDate: fromIsoDate(input.deliveryDate),
      servicePeriodStart: fromIsoDate(input.servicePeriodStart),
      servicePeriodEnd: fromIsoDate(input.servicePeriodEnd),
      currency: input.currency,
      buyerReference: input.buyerReference,
      purchaseOrderReference: input.purchaseOrderReference,
      note: input.note,
      paymentTerms: input.paymentTerms,
    };
  }

  private async replaceLines(
    tx: Tx,
    organizationId: string,
    invoiceId: string,
    input: InvoiceDraftInput,
  ): Promise<void> {
    await tx.invoiceLine.deleteMany({ where: { invoiceId } });
    if (input.lines.length === 0) return;
    await tx.invoiceLine.createMany({
      data: input.lines.map((line, index) => ({
        organizationId,
        invoiceId,
        position: index + 1,
        productId: line.productId ?? null,
        name: line.name,
        description: line.description,
        quantity: line.quantity,
        unitCode: line.unitCode,
        unitPrice: line.unitPrice,
        vatCategory: line.vatCategory,
        vatRate: ['S', 'Z'].includes(line.vatCategory) ? line.vatRate : '0',
      })),
    });
  }

  /** Caches the calculated totals on the draft and its lines (for lists and dashboards). */
  private async storeTotals(tx: Tx, organizationId: string, id: string): Promise<Invoice> {
    const invoice = await tx.invoice.findUniqueOrThrow({ where: { id } });
    const { invoice: canonical } = await this.canonical(organizationId, invoice, tx);
    if (!canonical) {
      return tx.invoice.update({
        where: { id },
        data: { netCents: 0n, vatCents: 0n, grossCents: 0n, dueCents: 0n },
      });
    }
    const lines = await tx.invoiceLine.findMany({
      where: { invoiceId: id },
      orderBy: { position: 'asc' },
    });
    await Promise.all(
      lines.map((line, index) =>
        tx.invoiceLine.update({
          where: { id: line.id },
          data: { netCents: centsToBigInt(canonical.lines[index]?.netAmount.amount ?? 0) },
        }),
      ),
    );
    return tx.invoice.update({ where: { id }, data: this.totalColumns(canonical) });
  }

  private totalColumns(canonical: CanonicalInvoice) {
    return {
      netCents: centsToBigInt(canonical.totals.totalWithoutVat.amount),
      vatCents: centsToBigInt(canonical.totals.vatTotal?.amount ?? 0),
      grossCents: centsToBigInt(canonical.totals.totalWithVat.amount),
      dueCents: centsToBigInt(canonical.totals.amountDue.amount),
    };
  }
}
