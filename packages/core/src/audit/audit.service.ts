import { Injectable } from '@nestjs/common';
import type { ActorType, MemberRole, Prisma } from '@prisma/client';
import { PrismaService, type Tx } from '../database/prisma.service';

/** Who is acting: a signed-in member, an API key or the system (workers). */
export interface Actor {
  type: ActorType;
  id: string | null;
  label: string;
  organizationId: string;
  role: MemberRole;
}

export const systemActor = (organizationId: string): Actor => ({
  type: 'SYSTEM',
  id: null,
  label: 'system',
  organizationId,
  role: 'OWNER',
});

export type AuditAction =
  | 'create'
  | 'update'
  | 'delete'
  | 'finalize'
  | 'send'
  | 'pay'
  | 'cancel'
  | 'receive'
  | 'export'
  | 'view'
  | 'download'
  | 'invite'
  | 'role_change'
  | 'api_key_create'
  | 'api_key_revoke'
  | 'webhook_create'
  | 'webhook_delete'
  | 'archive_verify'
  | 'archive_export'
  | 'settings_update'
  | 'login';

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /** Writes an audit event; inside `tx` when given, so it commits with the change. */
  async record(
    actor: Actor,
    action: AuditAction,
    entityType: string,
    entityId: string | null,
    metadata: Prisma.InputJsonObject = {},
    tx?: Tx,
  ): Promise<void> {
    const data = {
      organizationId: actor.organizationId,
      actorType: actor.type,
      actorId: actor.id,
      actorLabel: actor.label,
      action,
      entityType,
      entityId,
      metadata,
    };
    if (tx) {
      await tx.auditEvent.create({ data });
    } else {
      await this.prisma.tenant(actor.organizationId).auditEvent.create({ data });
    }
  }
}
