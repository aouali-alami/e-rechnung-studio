import type { Actor } from '@erechnung/core';
import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';
import type { MemberRole } from '@prisma/client';
import type { Request } from 'express';

export const IS_PUBLIC = 'isPublic';
export const ROLES = 'roles';

/** Route or resolver that needs no authentication. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Roles allowed to call the handler; without it any authenticated member may. */
export const Roles = (...roles: MemberRole[]) => SetMetadata(ROLES, roles);

/** Roles that may change data (create, finalize, settings). */
export const WRITERS: MemberRole[] = ['OWNER', 'ACCOUNTANT'];

export type AuthenticatedRequest = Request & { actor?: Actor; userId?: string };

export function requestOf(context: ExecutionContext): AuthenticatedRequest {
  if (context.getType<string>() === 'graphql') {
    return GqlExecutionContext.create(context).getContext<{ req: AuthenticatedRequest }>().req;
  }
  return context.switchToHttp().getRequest<AuthenticatedRequest>();
}

/** The authenticated actor (member or API key) of the current request. */
export const CurrentActor = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  const actor = requestOf(context).actor;
  if (!actor) {
    throw new Error('CurrentActor used on a public handler');
  }
  return actor;
});
