import { type Actor, PrismaService } from '@erechnung/core';
import {
  Args,
  Context,
  ID,
  Mutation,
  Parent,
  Query,
  ResolveField,
  Resolver,
} from '@nestjs/graphql';
import { MemberRole } from '@prisma/client';
import { AuthService } from '../auth/auth.service';
import { CurrentActor, Roles, WRITERS } from '../auth/decorators';
import type { GqlContext } from '../graphql/context';
import { Invitation, Me, Member, Organization, OrganizationSettingsInput } from '../graphql/types';
import { OrganizationsService } from './organizations.service';

@Resolver(() => Organization)
export class OrganizationsResolver {
  constructor(
    private readonly organizations: OrganizationsService,
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
  ) {}

  @Query(() => Me)
  async me(@CurrentActor() actor: Actor, @Context() ctx: GqlContext): Promise<Me> {
    const userId = ctx.req.userId;
    if (!userId) {
      return {
        user: null,
        role: actor.role,
        organizationId: actor.organizationId,
        memberships: [],
      };
    }
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    return {
      user: { id: user.id, email: user.email, name: user.name, locale: user.locale },
      role: actor.role,
      organizationId: actor.organizationId,
      memberships: await this.auth.memberships(userId),
    };
  }

  @Query(() => Organization)
  organization(@CurrentActor() actor: Actor) {
    return this.organizations.get(actor);
  }

  @Mutation(() => Organization)
  @Roles(...WRITERS)
  updateOrganizationSettings(
    @CurrentActor() actor: Actor,
    @Args('input') input: OrganizationSettingsInput,
  ) {
    return this.organizations.updateSettings(actor, input);
  }

  @ResolveField(() => String, {
    nullable: true,
    description: 'Bank details: owners and accountants only',
  })
  iban(@Parent() organization: Organization, @Context() ctx: GqlContext) {
    return ctx.req.actor?.role === 'VIEWER' ? null : organization.iban;
  }

  @ResolveField(() => String, {
    nullable: true,
    description: 'Bank details: owners and accountants only',
  })
  bic(@Parent() organization: Organization, @Context() ctx: GqlContext) {
    return ctx.req.actor?.role === 'VIEWER' ? null : organization.bic;
  }

  @ResolveField(() => [Member])
  members(@CurrentActor() actor: Actor) {
    return this.organizations.members(actor);
  }

  @ResolveField(() => [Invitation])
  invitations(@CurrentActor() actor: Actor) {
    return actor.role === 'OWNER' ? this.organizations.invitations(actor) : [];
  }

  @Mutation(() => Invitation, {
    description: 'Returns an invitation link to share with the new member',
  })
  @Roles('OWNER')
  inviteMember(
    @CurrentActor() actor: Actor,
    @Args('email') email: string,
    @Args('role', { type: () => MemberRole }) role: MemberRole,
  ) {
    return this.organizations.invite(actor, { email, role });
  }

  @Mutation(() => Member)
  @Roles('OWNER')
  async changeMemberRole(
    @CurrentActor() actor: Actor,
    @Args('memberId', { type: () => ID }) memberId: string,
    @Args('role', { type: () => MemberRole }) role: MemberRole,
  ) {
    await this.organizations.changeRole(actor, memberId, role);
    const members = await this.organizations.members(actor);
    return members.find((member) => member.id === memberId);
  }
}
