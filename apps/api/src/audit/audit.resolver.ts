import { type Actor, PrismaService } from '@erechnung/core';
import { Args, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import type { Prisma } from '@prisma/client';
import { ArchiveExportService } from '../archive/archive-export.service';
import { CurrentActor } from '../auth/decorators';
import { afterCursor, clampFirst, encodeCursor, toPage } from '../common/cursor';
import { toConnection } from '../graphql/connection';
import { money } from '../graphql/mappers';
import {
  ArchiveEntryPage,
  ArchiveYear,
  AuditEvent,
  ChainVerification,
  Dashboard,
} from '../graphql/types';
import { ObjectType } from '@nestjs/graphql';
import { ConnectionType } from '../graphql/connection';
import { DashboardService } from './dashboard.service';

@ObjectType()
export class AuditEventConnection extends ConnectionType(AuditEvent, 'AuditEvent') {}

@Resolver()
export class InsightsResolver {
  constructor(
    private readonly dashboardService: DashboardService,
    private readonly archive: ArchiveExportService,
    private readonly prisma: PrismaService,
  ) {}

  @Query(() => Dashboard)
  async dashboard(@CurrentActor() actor: Actor): Promise<Dashboard> {
    const data = await this.dashboardService.dashboard(actor);
    return {
      ...data,
      openAmount: money(data.openAmount, data.currency),
      overdueAmount: money(data.overdueAmount, data.currency),
      recentReceived: data.recentReceived.map((row) => ({ ...row, createdAt: row.receivedAt })),
    };
  }

  @Query(() => AuditEventConnection)
  async auditEvents(
    @CurrentActor() actor: Actor,
    @Args('entityType', { nullable: true }) entityType?: string,
    @Args('entityId', { nullable: true }) entityId?: string,
    @Args('first', { type: () => Int, nullable: true }) first?: number,
    @Args('after', { nullable: true }) after?: string,
  ) {
    const take = clampFirst(first);
    const where: Prisma.AuditEventWhereInput = {
      ...(entityType && { entityType }),
      ...(entityId && { entityId }),
    };
    const db = this.prisma.tenant(actor.organizationId);
    const [rows, total] = await Promise.all([
      db.auditEvent.findMany({
        where: { AND: [where, afterCursor(after)] },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: take + 1,
      }),
      db.auditEvent.count({ where }),
    ]);
    return toConnection(toPage(rows, take, total), encodeCursor);
  }

  @Query(() => [ArchiveYear])
  archiveYears(@CurrentActor() actor: Actor) {
    return this.archive.years(actor);
  }

  @Query(() => ArchiveEntryPage)
  archiveEntries(
    @CurrentActor() actor: Actor,
    @Args('year', { type: () => Int }) year: number,
    @Args('first', { type: () => Int, defaultValue: 50 }) first: number,
    @Args('skip', { type: () => Int, defaultValue: 0 }) skip: number,
  ) {
    return this.archive.entries(actor, year, first, skip);
  }

  @Mutation(() => ChainVerification, { description: 'Recomputes the archive hash chain' })
  verifyArchive(
    @CurrentActor() actor: Actor,
    @Args('checkContent', { defaultValue: false }) checkContent: boolean,
  ) {
    return this.archive.verify(actor, checkContent);
  }
}
