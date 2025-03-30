import {
  type Actor,
  ArchiveService,
  AuditService,
  PrismaService,
  StorageService,
} from '@erechnung/core';
import { Injectable } from '@nestjs/common';
import archiver from 'archiver';
import type { Writable } from 'node:stream';
import { BadInputError, ForbiddenError } from '../common/errors';

export interface ArchiveYear {
  year: number;
  documents: number;
  issued: number;
  received: number;
}

@Injectable()
export class ArchiveExportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly archive: ArchiveService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
  ) {}

  async years(actor: Actor): Promise<ArchiveYear[]> {
    const rows = await this.prisma.inTenant(
      actor.organizationId,
      (tx) =>
        tx.$queryRaw<Array<{ year: number; documents: bigint; issued: bigint; received: bigint }>>`
        SELECT extract(year FROM created_at)::int AS year,
               count(*) AS documents,
               count(*) FILTER (WHERE kind = 'ISSUED_DOCUMENT') AS issued,
               count(*) FILTER (WHERE kind = 'RECEIVED_DOCUMENT') AS received
        FROM archive_entries GROUP BY 1 ORDER BY 1 DESC`,
    );
    return rows.map((row) => ({
      year: row.year,
      documents: Number(row.documents),
      issued: Number(row.issued),
      received: Number(row.received),
    }));
  }

  async entries(actor: Actor, year: number, first = 50, skip = 0) {
    const { from, to } = yearRange(year);
    const db = this.prisma.tenant(actor.organizationId);
    const [nodes, total] = await Promise.all([
      db.archiveEntry.findMany({
        where: { createdAt: { gte: from, lt: to } },
        orderBy: { seq: 'desc' },
        take: Math.min(first, 200),
        skip,
      }),
      db.archiveEntry.count({ where: { createdAt: { gte: from, lt: to } } }),
    ]);
    return { nodes, total };
  }

  async verify(actor: Actor, checkContent = false) {
    const result = await this.archive.verify(actor.organizationId, { checkContent });
    await this.audit.record(actor, 'archive_verify', 'archive', null, {
      valid: result.valid,
      entries: result.entries,
      ...(result.brokenAt && { brokenAtSeq: result.brokenAt.seq }),
    });
    return result;
  }

  /**
   * Streams a ZIP with every archived file of the year, an index (index.json) with
   * hashes and chain data, and the audit log of that year (audit-log.json).
   */
  async exportYear(actor: Actor, year: number, output: Writable): Promise<void> {
    if (actor.role === 'VIEWER') throw new ForbiddenError();
    if (!Number.isInteger(year) || year < 2000 || year > 2100)
      throw new BadInputError('Invalid year');
    const { from, to } = yearRange(year);
    const db = this.prisma.tenant(actor.organizationId);
    const [entries, auditEvents, verification] = await Promise.all([
      db.archiveEntry.findMany({
        where: { createdAt: { gte: from, lt: to } },
        orderBy: { seq: 'asc' },
      }),
      db.auditEvent.findMany({
        where: { createdAt: { gte: from, lt: to } },
        orderBy: { createdAt: 'asc' },
      }),
      this.archive.verify(actor.organizationId),
    ]);

    const zip = archiver('zip', { zlib: { level: 6 } });
    const finished = new Promise<void>((resolve, reject) => {
      output.on('close', resolve);
      output.on('finish', resolve);
      zip.on('error', reject);
    });
    zip.pipe(output);

    const index = entries.map((entry) => ({
      seq: entry.seq,
      kind: entry.kind,
      file: `files/${String(entry.seq).padStart(6, '0')}_${entry.fileName}`,
      invoiceNumber: entry.invoiceNumber,
      mimeType: entry.mimeType,
      size: entry.size,
      sha256: entry.sha256,
      prevHash: entry.prevHash,
      chainHash: entry.chainHash,
      archivedAt: entry.createdAt.toISOString(),
    }));
    for (const [position, entry] of entries.entries()) {
      zip.append(await this.storage.get(entry.storageKey), {
        name: index[position]?.file ?? entry.fileName,
      });
    }
    zip.append(
      JSON.stringify(
        {
          organizationId: actor.organizationId,
          year,
          exportedAt: new Date().toISOString(),
          chainVerification: verification,
          entries: index,
        },
        null,
        2,
      ),
      { name: 'index.json' },
    );
    zip.append(
      JSON.stringify(
        auditEvents.map((event) => ({
          at: event.createdAt.toISOString(),
          actorType: event.actorType,
          actor: event.actorLabel,
          action: event.action,
          entityType: event.entityType,
          entityId: event.entityId,
          metadata: event.metadata,
        })),
        null,
        2,
      ),
      { name: 'audit-log.json' },
    );
    zip.append(
      [
        `Archive export ${year}`,
        '',
        'files/          the archived documents exactly as stored',
        'index.json      SHA-256 and hash-chain data for every file',
        'audit-log.json  who created, finalized, sent, received, viewed or exported what',
        '',
        'Check a file: sha256sum files/<name> must equal its "sha256" in index.json.',
      ].join('\n'),
      { name: 'README.txt' },
    );
    await this.audit.record(actor, 'archive_export', 'archive', null, {
      year,
      files: entries.length,
    });
    await zip.finalize();
    await finished;
  }
}

function yearRange(year: number): { from: Date; to: Date } {
  return { from: new Date(Date.UTC(year, 0, 1)), to: new Date(Date.UTC(year + 1, 0, 1)) };
}
