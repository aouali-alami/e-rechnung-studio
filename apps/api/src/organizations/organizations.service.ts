import {
  type Actor,
  AuditService,
  ENV,
  type Env,
  PrismaService,
  randomToken,
  sha256Hex,
} from '@erechnung/core';
import { inviteMemberSchema, organizationSettingsSchema } from '@erechnung/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { MemberRole, Organization } from '@prisma/client';
import { BadInputError, ForbiddenError, NotFoundError } from '../common/errors';
import { parseInput } from '../common/zod';

const INVITATION_DAYS = 7;

@Injectable()
export class OrganizationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async get(actor: Actor): Promise<Organization> {
    const organization = await this.prisma
      .tenant(actor.organizationId)
      .organization.findUnique({ where: { id: actor.organizationId } });
    if (!organization) throw new NotFoundError('Organization');
    return organization;
  }

  async updateSettings(actor: Actor, raw: unknown): Promise<Organization> {
    if (actor.role !== 'OWNER' && actor.role !== 'ACCOUNTANT') throw new ForbiddenError();
    const data = parseInput(organizationSettingsSchema, raw);
    return this.prisma.inTenant(actor.organizationId, async (tx) => {
      const organization = await tx.organization.update({
        where: { id: actor.organizationId },
        data: { ...data, onboardedAt: new Date() },
      });
      await this.audit.record(
        actor,
        'settings_update',
        'organization',
        actor.organizationId,
        {},
        tx,
      );
      return organization;
    });
  }

  async members(actor: Actor) {
    const members = await this.prisma.tenant(actor.organizationId).member.findMany({
      where: { organizationId: actor.organizationId },
      include: { user: { select: { id: true, email: true, name: true } } },
      orderBy: { createdAt: 'asc' },
    });
    return members.map((member) => ({
      id: member.id,
      role: member.role,
      createdAt: member.createdAt,
      userId: member.user.id,
      email: member.user.email,
      name: member.user.name,
    }));
  }

  async invitations(actor: Actor) {
    return this.prisma.tenant(actor.organizationId).invitation.findMany({
      where: {
        organizationId: actor.organizationId,
        acceptedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /** Creates an invitation and returns the link; sending it is left to the inviting person. */
  async invite(
    actor: Actor,
    raw: unknown,
  ): Promise<{ id: string; email: string; role: MemberRole; acceptUrl: string; expiresAt: Date }> {
    this.assertOwner(actor);
    const input = parseInput(inviteMemberSchema, raw);
    const token = randomToken(32);
    const invitation = await this.prisma.inTenant(actor.organizationId, async (tx) => {
      const created = await tx.invitation.create({
        data: {
          organizationId: actor.organizationId,
          email: input.email,
          role: input.role,
          tokenHash: sha256Hex(token),
          expiresAt: new Date(Date.now() + INVITATION_DAYS * 24 * 3600 * 1000),
          createdById: actor.id ?? '',
        },
      });
      await this.audit.record(
        actor,
        'invite',
        'member',
        created.id,
        { email: input.email, role: input.role },
        tx,
      );
      return created;
    });
    return {
      id: invitation.id,
      email: invitation.email,
      role: invitation.role,
      expiresAt: invitation.expiresAt,
      acceptUrl: `${this.env.WEB_URL}/invitation?token=${token}`,
    };
  }

  async changeRole(actor: Actor, memberId: string, role: MemberRole) {
    this.assertOwner(actor);
    return this.prisma.inTenant(actor.organizationId, async (tx) => {
      const member = await tx.member.findUnique({ where: { id: memberId } });
      if (!member) throw new NotFoundError('Member', memberId);
      if (member.role === 'OWNER' && role !== 'OWNER') {
        const owners = await tx.member.count({ where: { role: 'OWNER' } });
        if (owners <= 1) throw new BadInputError('The organization needs at least one owner');
      }
      const updated = await tx.member.update({ where: { id: memberId }, data: { role } });
      await this.audit.record(
        actor,
        'role_change',
        'member',
        memberId,
        { from: member.role, to: role },
        tx,
      );
      return updated;
    });
  }

  private assertOwner(actor: Actor): void {
    if (actor.role !== 'OWNER' || actor.type !== 'USER')
      throw new ForbiddenError('Only owners can manage members');
  }
}
