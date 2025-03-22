import { Injectable } from '@nestjs/common';
import type { ArchiveEntry } from '@prisma/client';
import { sha256Hex } from '../crypto/crypto';
import { PrismaService, type Tx } from '../database/prisma.service';
import { StorageService } from '../storage/storage.service';

export const GENESIS_HASH = '0'.repeat(64);

export interface ArchiveInput {
  kind: 'ISSUED_DOCUMENT' | 'RECEIVED_DOCUMENT';
  documentId?: string;
  receivedInvoiceId?: string;
  invoiceNumber?: string;
  fileName: string;
  storageKey: string;
  mimeType: string;
  size: number;
  sha256: string;
}

/** The fields that the chain hash covers, in a fixed order. */
export function chainHashOf(entry: {
  organizationId: string;
  seq: number;
  kind: string;
  fileName: string;
  sha256: string;
  size: number;
  prevHash: string;
  createdAt: Date;
}): string {
  return sha256Hex(
    [
      entry.organizationId,
      entry.seq,
      entry.kind,
      entry.fileName,
      entry.sha256,
      entry.size,
      entry.prevHash,
      entry.createdAt.toISOString(),
    ].join('|'),
  );
}

export interface ChainVerification {
  valid: boolean;
  entries: number;
  /** First entry where the chain is broken, if any. */
  brokenAt?: { seq: number; entryId: string; reason: string };
  lastHash: string;
}

/**
 * GoBD-oriented archive: every stored document gets an append-only entry with its
 * SHA-256 and a hash over the previous entry, so any later change is detectable.
 */
@Injectable()
export class ArchiveService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  /**
   * Appends an entry. Must run inside a tenant transaction; an advisory lock per
   * organization gives the chain a strict order even under concurrent writers.
   */
  async append(tx: Tx, organizationId: string, input: ArchiveInput): Promise<ArchiveEntry> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${organizationId}, 42))`;
    const last = await tx.archiveEntry.findFirst({
      where: { organizationId },
      orderBy: { seq: 'desc' },
      select: { seq: true, chainHash: true },
    });
    const seq = (last?.seq ?? 0) + 1;
    const prevHash = last?.chainHash ?? GENESIS_HASH;
    const createdAt = new Date();
    const chainHash = chainHashOf({ organizationId, seq, prevHash, createdAt, ...input });
    return tx.archiveEntry.create({
      data: { organizationId, seq, prevHash, chainHash, createdAt, ...input },
    });
  }

  /**
   * Recomputes the chain. With `checkContent` every stored object is downloaded
   * and its SHA-256 compared with the archived one.
   */
  async verify(
    organizationId: string,
    options: { checkContent?: boolean } = {},
  ): Promise<ChainVerification> {
    const db = this.prisma.tenant(organizationId);
    let prevHash = GENESIS_HASH;
    let expectedSeq = 1;
    let count = 0;
    const pageSize = 500;
    for (let offset = 0; ; offset += pageSize) {
      const entries = await db.archiveEntry.findMany({
        where: { organizationId },
        orderBy: { seq: 'asc' },
        skip: offset,
        take: pageSize,
      });
      for (const entry of entries) {
        const broken = (reason: string): ChainVerification => ({
          valid: false,
          entries: count,
          brokenAt: { seq: entry.seq, entryId: entry.id, reason },
          lastHash: prevHash,
        });
        if (entry.seq !== expectedSeq) return broken(`expected sequence ${expectedSeq}`);
        if (entry.prevHash !== prevHash) return broken('previous hash does not match');
        if (chainHashOf(entry) !== entry.chainHash)
          return broken('entry hash does not match its content');
        if (options.checkContent) {
          const content = await this.storage.get(entry.storageKey);
          if (sha256Hex(content) !== entry.sha256) return broken('stored file was changed');
        }
        prevHash = entry.chainHash;
        expectedSeq += 1;
        count += 1;
      }
      if (entries.length < pageSize) break;
    }
    return { valid: true, entries: count, lastHash: prevHash };
  }
}
