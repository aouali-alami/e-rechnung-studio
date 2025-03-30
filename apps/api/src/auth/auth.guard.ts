import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { MemberRole } from '@prisma/client';
import { ForbiddenError, UnauthorizedError } from '../common/errors';
import { AuthService } from './auth.service';
import { IS_PUBLIC, requestOf, ROLES } from './decorators';

/**
 * Global guard for REST and GraphQL: resolves the bearer token (user JWT or API key)
 * to an actor and enforces `@Roles`. Row-Level Security still applies underneath.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const handlers = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, handlers)) {
      return true;
    }
    const request = requestOf(context);
    if (!request.actor) {
      const header = request.headers?.authorization;
      const bearer = header?.startsWith('Bearer ') ? header.slice(7).trim() : undefined;
      if (!bearer) {
        throw new UnauthorizedError();
      }
      const { actor, userId } = await this.auth.authenticate(bearer);
      request.actor = actor;
      request.userId = userId;
    }
    const roles = this.reflector.getAllAndOverride<MemberRole[] | undefined>(ROLES, handlers);
    if (roles && !roles.includes(request.actor.role)) {
      throw new ForbiddenError();
    }
    return true;
  }
}
