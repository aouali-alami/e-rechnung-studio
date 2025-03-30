import { type Actor, centsToNumber, PrismaService } from '@erechnung/core';
import { Injectable } from '@nestjs/common';
import type { InvoiceStatus } from '@prisma/client';
import { todayIso } from '../common/dates';

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async dashboard(actor: Actor) {
    const db = this.prisma.tenant(actor.organizationId);
    const today = new Date(`${todayIso()}T00:00:00.000Z`);
    const openStatuses: InvoiceStatus[] = ['FINALIZED', 'SENT'];
    const [byStatus, open, overdue, recentReceived, failedDocuments, organization] =
      await Promise.all([
        db.invoice.groupBy({ by: ['status'], where: { type: 'INVOICE' }, _count: { _all: true } }),
        db.invoice.aggregate({
          where: { type: 'INVOICE', status: { in: openStatuses } },
          _sum: { dueCents: true },
          _count: { _all: true },
        }),
        db.invoice.aggregate({
          where: { type: 'INVOICE', status: { in: openStatuses }, dueDate: { lt: today } },
          _sum: { dueCents: true },
          _count: { _all: true },
        }),
        db.receivedInvoice.findMany({ orderBy: { receivedAt: 'desc' }, take: 5 }),
        db.document.findMany({
          where: { status: { in: ['INVALID', 'FAILED'] } },
          orderBy: { updatedAt: 'desc' },
          take: 5,
          include: {
            invoice: { select: { id: true, number: true } },
            receivedInvoice: { select: { id: true, invoiceNumber: true, supplierName: true } },
          },
        }),
        db.organization.findUnique({
          where: { id: actor.organizationId },
          select: { onboardedAt: true },
        }),
      ]);
    const statuses: InvoiceStatus[] = ['DRAFT', 'FINALIZED', 'SENT', 'PAID', 'CANCELLED'];
    return {
      currency: 'EUR',
      openAmount: centsToNumber(open._sum.dueCents),
      openCount: open._count._all,
      overdueAmount: centsToNumber(overdue._sum.dueCents),
      overdueCount: overdue._count._all,
      countsByStatus: statuses.map((status) => ({
        status,
        count: byStatus.find((entry) => entry.status === status)?._count._all ?? 0,
      })),
      recentReceived,
      validationProblems: failedDocuments.map((document) => ({
        documentId: document.id,
        format: document.format,
        status: document.status,
        reason: document.failureReason,
        invoiceId: document.invoice?.id ?? null,
        invoiceNumber: document.invoice?.number ?? null,
        receivedInvoiceId: document.receivedInvoice?.id ?? null,
        label:
          document.invoice?.number ??
          document.receivedInvoice?.invoiceNumber ??
          document.receivedInvoice?.supplierName ??
          null,
        updatedAt: document.updatedAt,
      })),
      onboarded: Boolean(organization?.onboardedAt),
    };
  }
}
