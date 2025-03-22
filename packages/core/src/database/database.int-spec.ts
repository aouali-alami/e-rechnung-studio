import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { ArchiveService, GENESIS_HASH } from '../archive/archive.service';
import type { Env } from '../config/env';
import type { StorageService } from '../storage/storage.service';
import { PrismaService } from './prisma.service';

/**
 * Proves the database-level guarantees: tenant isolation through Row-Level Security,
 * immutability of finalized invoices, append-only archive and audit tables, and
 * tamper detection in the archive hash chain.
 */
let prisma: PrismaService;
let owner: Client;
const orgA = randomUUID();
const orgB = randomUUID();
let customerA: string;
let customerB: string;

beforeAll(async () => {
  owner = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  await owner.connect();
  prisma = new PrismaService({ APP_DATABASE_URL: process.env.TEST_APP_DATABASE_URL } as Env);
  await prisma.$connect();

  for (const [id, name] of [
    [orgA, 'Tenant A GmbH'],
    [orgB, 'Tenant B GmbH'],
  ] as const) {
    await prisma.inTenant(id, (tx) => tx.organization.create({ data: { id, name } }));
  }
  customerA = (
    await prisma.inTenant(orgA, (tx) =>
      tx.customer.create({ data: { organizationId: orgA, name: 'Kunde von A' } }),
    )
  ).id;
  customerB = (
    await prisma.inTenant(orgB, (tx) =>
      tx.customer.create({ data: { organizationId: orgB, name: 'Kunde von B' } }),
    )
  ).id;
});

afterAll(async () => {
  await prisma.$disconnect();
  await owner.end();
});

describe('Row-Level Security', () => {
  it('returns no tenant rows at all without a tenant context', async () => {
    // The bare client has no app.current_org_id: even an unfiltered query sees nothing.
    expect(await prisma.customer.findMany()).toEqual([]);
    expect(await prisma.organization.count()).toBe(0);
    const { rows } = await owner.query('SELECT count(*)::int AS n FROM customers');
    expect(rows[0].n).toBeGreaterThanOrEqual(2);
  });

  it('a query without any tenant filter only returns the current tenant', async () => {
    const seenByA = await prisma.tenant(orgA).customer.findMany();
    expect(seenByA.map((customer) => customer.id)).toEqual([customerA]);
    const seenByB = await prisma.tenant(orgB).customer.findMany();
    expect(seenByB.map((customer) => customer.id)).toEqual([customerB]);
  });

  it('cannot read another tenant row even by its id', async () => {
    expect(await prisma.tenant(orgA).customer.findUnique({ where: { id: customerB } })).toBeNull();
    expect(await prisma.tenant(orgA).organization.findUnique({ where: { id: orgB } })).toBeNull();
  });

  it('cannot write rows for another tenant', async () => {
    await expect(
      prisma.inTenant(orgA, (tx) =>
        tx.customer.create({ data: { organizationId: orgB, name: 'Eingeschleust' } }),
      ),
    ).rejects.toThrow(/row-level security/i);
  });

  it('cannot update or delete another tenant row', async () => {
    const updated = await prisma
      .tenant(orgA)
      .customer.updateMany({ where: { id: customerB }, data: { name: 'Übernommen' } });
    expect(updated.count).toBe(0);
    const deleted = await prisma.tenant(orgA).customer.deleteMany({});
    expect(deleted.count).toBe(1); // only its own customer
    const { rows } = await owner.query('SELECT name FROM customers WHERE id = $1', [customerB]);
    expect(rows[0].name).toBe('Kunde von B');
    customerA = (
      await prisma.inTenant(orgA, (tx) =>
        tx.customer.create({ data: { organizationId: orgA, name: 'Kunde von A' } }),
      )
    ).id;
  });

  it('rejects an organization id that is not a UUID', () => {
    expect(() => prisma.tenant("x' OR '1'='1")).toThrow(/Invalid organization id/);
  });

  it('runs as a role without privileges on the migration table', async () => {
    await expect(prisma.$queryRaw`SELECT * FROM "_prisma_migrations"`).rejects.toThrow(
      /permission denied/i,
    );
  });
});

describe('finalized invoices are immutable in the database', () => {
  let invoiceId: string;

  beforeAll(async () => {
    invoiceId = await prisma.inTenant(orgA, async (tx) => {
      const invoice = await tx.invoice.create({
        data: {
          organizationId: orgA,
          customerId: customerA,
          issueDate: new Date('2025-04-01'),
          lines: {
            create: {
              organizationId: orgA,
              position: 1,
              name: 'Beratung',
              quantity: '1',
              unitPrice: '100',
              vatCategory: 'S',
              vatRate: '19',
            },
          },
        },
      });
      return invoice.id;
    });
  });

  it('allows changing a draft', async () => {
    await prisma.inTenant(orgA, (tx) =>
      tx.invoice.update({ where: { id: invoiceId }, data: { note: 'Entwurf' } }),
    );
  });

  it('blocks changes and deletion after finalize, also for its lines', async () => {
    await prisma.inTenant(orgA, (tx) =>
      tx.invoice.update({
        where: { id: invoiceId },
        data: {
          status: 'FINALIZED',
          number: `RE-${invoiceId.slice(0, 8)}`,
          finalizedAt: new Date(),
        },
      }),
    );
    await expect(
      prisma.inTenant(orgA, (tx) =>
        tx.invoice.update({ where: { id: invoiceId }, data: { netCents: 1n } }),
      ),
    ).rejects.toThrow(/immutable/);
    await expect(
      prisma.inTenant(orgA, (tx) => tx.invoice.delete({ where: { id: invoiceId } })),
    ).rejects.toThrow(/cannot be deleted/);
    await expect(
      prisma.inTenant(orgA, (tx) =>
        tx.invoiceLine.updateMany({ where: { invoiceId }, data: { name: 'Geändert' } }),
      ),
    ).rejects.toThrow(/finalized invoice/);
  });

  it('allows the lifecycle transitions and nothing backwards', async () => {
    await prisma.inTenant(orgA, (tx) =>
      tx.invoice.update({ where: { id: invoiceId }, data: { status: 'SENT', sentAt: new Date() } }),
    );
    await expect(
      prisma.inTenant(orgA, (tx) =>
        tx.invoice.update({ where: { id: invoiceId }, data: { status: 'DRAFT' } }),
      ),
    ).rejects.toThrow(/immutable/);
    await prisma.inTenant(orgA, (tx) =>
      tx.invoice.update({ where: { id: invoiceId }, data: { status: 'PAID', paidAt: new Date() } }),
    );
  });

  it('also protects against the owner role', async () => {
    await expect(
      owner.query('UPDATE invoices SET net_cents = 5 WHERE id = $1', [invoiceId]),
    ).rejects.toThrow(/immutable/);
  });
});

describe('archive and audit log', () => {
  const storage = {} as StorageService;
  let archive: ArchiveService;

  beforeAll(() => {
    archive = new ArchiveService(prisma, storage);
  });

  const appendEntry = (n: number) =>
    prisma.inTenant(orgA, (tx) =>
      archive.append(tx, orgA, {
        kind: 'ISSUED_DOCUMENT',
        fileName: `RE-${n}.xml`,
        storageKey: `${orgA}/${n}`,
        mimeType: 'application/xml',
        size: 100 + n,
        sha256: String(n).repeat(64).slice(0, 64),
      }),
    );

  it('chains entries and verifies the chain', async () => {
    const first = await appendEntry(1);
    expect(first.seq).toBe(1);
    expect(first.prevHash).toBe(GENESIS_HASH);
    const second = await appendEntry(2);
    expect(second.prevHash).toBe(first.chainHash);
    expect(await archive.verify(orgA)).toMatchObject({ valid: true, entries: 2 });
  });

  it('keeps a strict sequence under concurrent appends', async () => {
    await Promise.all([3, 4, 5, 6, 7, 8].map(appendEntry));
    const result = await archive.verify(orgA);
    expect(result).toMatchObject({ valid: true, entries: 8 });
  });

  it('cannot be updated or deleted by the application role', async () => {
    await expect(
      prisma.inTenant(orgA, (tx) => tx.archiveEntry.updateMany({ data: { fileName: 'x' } })),
    ).rejects.toThrow(/permission denied/i);
    await expect(prisma.inTenant(orgA, (tx) => tx.archiveEntry.deleteMany({}))).rejects.toThrow(
      /permission denied/i,
    );
    await prisma.inTenant(orgA, (tx) =>
      tx.auditEvent.create({
        data: { organizationId: orgA, actorType: 'SYSTEM', action: 'create', entityType: 'test' },
      }),
    );
    await expect(prisma.inTenant(orgA, (tx) => tx.auditEvent.deleteMany({}))).rejects.toThrow(
      /permission denied/i,
    );
  });

  it('detects an entry that was changed behind the application', async () => {
    // Simulates tampering by a database administrator who disables the protection.
    await owner.query('ALTER TABLE archive_entries DISABLE TRIGGER archive_entries_append_only');
    await owner.query(
      "UPDATE archive_entries SET sha256 = repeat('f', 64) WHERE organization_id = $1 AND seq = 4",
      [orgA],
    );
    await owner.query('ALTER TABLE archive_entries ENABLE TRIGGER archive_entries_append_only');
    const result = await archive.verify(orgA);
    expect(result.valid).toBe(false);
    expect(result.brokenAt).toMatchObject({
      seq: 4,
      reason: 'entry hash does not match its content',
    });
    expect(result.entries).toBe(3);
  });

  it('keeps the chains of different tenants apart', async () => {
    expect(await archive.verify(orgB)).toEqual({ valid: true, entries: 0, lastHash: GENESIS_HASH });
  });
});
