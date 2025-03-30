import { type Actor, PrismaService } from '@erechnung/core';
import { Injectable } from '@nestjs/common';
import type {
  AuditEvent,
  Customer,
  Document,
  Invoice,
  InvoiceLine,
  Organization,
  ValidationReport,
} from '@prisma/client';
import DataLoader from 'dataloader';
import { type CanonicalResult, InvoicesService } from '../invoices/invoices.service';

export interface Loaders {
  organization: DataLoader<string, Organization | null>;
  customer: DataLoader<string, Customer | null>;
  invoice: DataLoader<string, Invoice | null>;
  linesByInvoice: DataLoader<string, InvoiceLine[]>;
  documentsByInvoice: DataLoader<string, Document[]>;
  documentsByReceived: DataLoader<string, Document[]>;
  reportByDocument: DataLoader<string, ValidationReport | null>;
  creditNotesByInvoice: DataLoader<string, Invoice[]>;
  auditByEntity: DataLoader<string, AuditEvent[]>;
  canonical: DataLoader<Invoice, CanonicalResult, string>;
}

const byKey = <T, K extends keyof T>(rows: T[], key: K) => {
  const map = new Map<unknown, T>();
  for (const row of rows) map.set(row[key], row);
  return map;
};

const groupBy = <T, K extends keyof T>(rows: T[], key: K) => {
  const map = new Map<unknown, T[]>();
  for (const row of rows) {
    const list = map.get(row[key]) ?? [];
    list.push(row);
    map.set(row[key], list);
  }
  return map;
};

/**
 * Request-scoped DataLoaders for every relation, so a list of N invoices with its
 * customers, lines, documents and totals costs a constant number of queries.
 */
@Injectable()
export class LoadersFactory {
  constructor(
    private readonly prisma: PrismaService,
    private readonly invoices: InvoicesService,
  ) {}

  create(actor: Actor | undefined): Loaders {
    const unauthenticated = () => Promise.reject(new Error('Not authenticated'));
    const db = actor ? this.prisma.tenant(actor.organizationId) : null;
    const run = <T>(fn: (client: NonNullable<typeof db>) => Promise<T>): Promise<T> =>
      db ? fn(db) : (unauthenticated() as Promise<T>);

    const organization = new DataLoader<string, Organization | null>((ids) =>
      run(async (client) => {
        const rows = await client.organization.findMany({ where: { id: { in: [...ids] } } });
        const map = byKey(rows, 'id');
        return ids.map((id) => map.get(id) ?? null);
      }),
    );
    const customer = new DataLoader<string, Customer | null>((ids) =>
      run(async (client) => {
        const map = byKey(
          await client.customer.findMany({ where: { id: { in: [...ids] } } }),
          'id',
        );
        return ids.map((id) => map.get(id) ?? null);
      }),
    );
    const invoice = new DataLoader<string, Invoice | null>((ids) =>
      run(async (client) => {
        const map = byKey(await client.invoice.findMany({ where: { id: { in: [...ids] } } }), 'id');
        return ids.map((id) => map.get(id) ?? null);
      }),
    );
    const linesByInvoice = new DataLoader<string, InvoiceLine[]>((ids) =>
      run(async (client) => {
        const rows = await client.invoiceLine.findMany({
          where: { invoiceId: { in: [...ids] } },
          orderBy: { position: 'asc' },
        });
        const map = groupBy(rows, 'invoiceId');
        return ids.map((id) => map.get(id) ?? []);
      }),
    );
    const documentsByInvoice = new DataLoader<string, Document[]>((ids) =>
      run(async (client) => {
        const rows = await client.document.findMany({
          where: { invoiceId: { in: [...ids] } },
          orderBy: { format: 'asc' },
        });
        const map = groupBy(rows, 'invoiceId');
        return ids.map((id) => map.get(id) ?? []);
      }),
    );
    const documentsByReceived = new DataLoader<string, Document[]>((ids) =>
      run(async (client) => {
        const rows = await client.document.findMany({
          where: { receivedInvoiceId: { in: [...ids] } },
        });
        const map = groupBy(rows, 'receivedInvoiceId');
        return ids.map((id) => map.get(id) ?? []);
      }),
    );
    const reportByDocument = new DataLoader<string, ValidationReport | null>((ids) =>
      run(async (client) => {
        const map = byKey(
          await client.validationReport.findMany({ where: { documentId: { in: [...ids] } } }),
          'documentId',
        );
        return ids.map((id) => map.get(id) ?? null);
      }),
    );
    const creditNotesByInvoice = new DataLoader<string, Invoice[]>((ids) =>
      run(async (client) => {
        const rows = await client.invoice.findMany({
          where: { originalInvoiceId: { in: [...ids] } },
          orderBy: { createdAt: 'asc' },
        });
        const map = groupBy(rows, 'originalInvoiceId');
        return ids.map((id) => map.get(id) ?? []);
      }),
    );
    const auditByEntity = new DataLoader<string, AuditEvent[]>((ids) =>
      run(async (client) => {
        const rows = await client.auditEvent.findMany({
          where: { entityId: { in: [...ids] } },
          orderBy: { createdAt: 'desc' },
          take: 50 * ids.length,
        });
        const map = groupBy(rows, 'entityId');
        return ids.map((id) => map.get(id) ?? []);
      }),
    );
    // Composes the loaders above: drafts need organization, customer, lines and the original.
    const canonical = new DataLoader<Invoice, CanonicalResult, string>(
      async (invoices) =>
        Promise.all(
          invoices.map(async (row) => {
            if (row.snapshot) return this.invoices.computeCanonical({ invoice: row } as never);
            const [org, buyer, lines, original] = await Promise.all([
              organization.load(row.organizationId),
              customer.load(row.customerId),
              linesByInvoice.load(row.id),
              row.originalInvoiceId ? invoice.load(row.originalInvoiceId) : Promise.resolve(null),
            ]);
            if (!org || !buyer) throw new Error('Invoice relations missing');
            return this.invoices.computeCanonical({
              organization: org,
              customer: buyer,
              invoice: row,
              lines,
              original,
            });
          }),
        ),
      { cacheKeyFn: (row) => `${row.id}:${row.updatedAt.getTime()}` },
    );

    return {
      organization,
      customer,
      invoice,
      linesByInvoice,
      documentsByInvoice,
      documentsByReceived,
      reportByDocument,
      creditNotesByInvoice,
      auditByEntity,
      canonical,
    };
  }
}
