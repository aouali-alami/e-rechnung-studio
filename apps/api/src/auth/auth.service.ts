import {
  type Actor,
  AuditService,
  ENV,
  type Env,
  PrismaService,
  randomToken,
  safeEqual,
  sha256Hex,
} from '@erechnung/core';
import type { LoginInput, SignUpInput } from '@erechnung/shared';
import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { MemberRole } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { BadInputError, ConflictError, ForbiddenError, UnauthorizedError } from '../common/errors';

/** Compared against when an email address is unknown, so timing does not reveal accounts. */
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 12);

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_DAYS = 30;
/** API keys look like `ers_live_<prefix>_<secret>`; only the prefix is stored in clear text. */
export const API_KEY_PATTERN = /^ers_live_([a-z0-9]{10})_([A-Za-z0-9_-]{32,})$/;

interface AccessTokenPayload {
  sub: string;
  org: string;
  role: MemberRole;
  name: string;
}

export interface Membership {
  organizationId: string;
  organizationName: string;
  role: MemberRole;
}

export interface Session {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: { id: string; email: string; name: string; locale: string };
  organizationId: string;
  role: MemberRole;
  memberships: Membership[];
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async signUp(input: SignUpInput): Promise<Session> {
    const existing = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (existing) {
      throw new ConflictError('EMAIL_TAKEN', 'An account with this email address already exists');
    }
    const user = await this.prisma.user.create({
      data: {
        email: input.email,
        name: input.name,
        locale: input.locale,
        passwordHash: await bcrypt.hash(input.password, 12),
      },
    });
    const organizationId = randomUUID();
    await this.prisma.inTenant(organizationId, async (tx) => {
      await tx.organization.create({
        data: {
          id: organizationId,
          name: input.organizationName,
          email: input.email,
          contactName: input.name,
        },
      });
      await tx.member.create({ data: { organizationId, userId: user.id, role: 'OWNER' } });
    });
    const actor = this.userActor(user.id, user.name, organizationId, 'OWNER');
    await this.audit.record(actor, 'create', 'organization', organizationId, {
      name: input.organizationName,
    });
    return this.issueSession(user, organizationId);
  }

  async login(input: LoginInput): Promise<Session> {
    const user = await this.prisma.user.findUnique({ where: { email: input.email } });
    const valid = await bcrypt.compare(input.password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !valid) {
      throw new UnauthorizedError('Email address or password is wrong');
    }
    const session = await this.issueSession(user, input.organizationId);
    await this.audit.record(
      this.userActor(user.id, user.name, session.organizationId, session.role),
      'login',
      'user',
      user.id,
    );
    return session;
  }

  /** Rotates the refresh token: the old one is revoked, a new pair is issued. */
  async refresh(refreshToken: string, organizationId?: string): Promise<Session> {
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: sha256Hex(refreshToken) },
      include: { user: true },
    });
    if (!stored || stored.revokedAt || stored.expiresAt < new Date()) {
      throw new UnauthorizedError('Session expired, please log in again');
    }
    await this.prisma.refreshToken.update({
      where: { id: stored.id },
      data: { revokedAt: new Date() },
    });
    return this.issueSession(stored.user, organizationId);
  }

  async logout(refreshToken: string | undefined): Promise<void> {
    if (refreshToken) {
      await this.prisma.refreshToken.updateMany({
        where: { tokenHash: sha256Hex(refreshToken), revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
  }

  async memberships(userId: string): Promise<Membership[]> {
    const rows = await this.prisma.$queryRaw<
      Array<{ organization_id: string; organization_name: string; role: MemberRole }>
    >`SELECT * FROM auth_memberships(${userId}::uuid)`;
    return rows.map((row) => ({
      organizationId: row.organization_id,
      organizationName: row.organization_name,
      role: row.role,
    }));
  }

  /** Accepts an invitation; creates the user account if the email address is new. */
  async acceptInvitation(input: {
    token: string;
    name: string;
    password: string;
  }): Promise<Session> {
    const [invitation] = await this.prisma.$queryRaw<
      Array<{
        id: string;
        organization_id: string;
        email: string;
        role: MemberRole;
        expires_at: Date;
        accepted_at: Date | null;
      }>
    >`SELECT * FROM auth_invitation(${sha256Hex(input.token)})`;
    if (!invitation || invitation.accepted_at || invitation.expires_at < new Date()) {
      throw new BadInputError('This invitation is invalid or has expired');
    }
    let user = await this.prisma.user.findUnique({ where: { email: invitation.email } });
    if (user) {
      if (!(await bcrypt.compare(input.password, user.passwordHash))) {
        throw new UnauthorizedError(
          'This email address already has an account; enter its password',
        );
      }
    } else {
      user = await this.prisma.user.create({
        data: {
          email: invitation.email,
          name: input.name,
          passwordHash: await bcrypt.hash(input.password, 12),
        },
      });
    }
    const userId = user.id;
    await this.prisma.inTenant(invitation.organization_id, async (tx) => {
      await tx.member.upsert({
        where: { organizationId_userId: { organizationId: invitation.organization_id, userId } },
        create: { organizationId: invitation.organization_id, userId, role: invitation.role },
        update: {},
      });
      await tx.invitation.update({
        where: { id: invitation.id },
        data: { acceptedAt: new Date() },
      });
    });
    return this.issueSession(user, invitation.organization_id);
  }

  /** Resolves an `Authorization: Bearer …` value to an actor: user JWT or organization API key. */
  async authenticate(bearer: string): Promise<{ actor: Actor; userId?: string }> {
    const apiKey = API_KEY_PATTERN.exec(bearer);
    if (apiKey) {
      return { actor: await this.authenticateApiKey(apiKey[1] as string, apiKey[2] as string) };
    }
    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(bearer, {
        secret: this.env.JWT_ACCESS_SECRET,
      });
    } catch {
      throw new UnauthorizedError('Invalid or expired token');
    }
    return {
      actor: this.userActor(payload.sub, payload.name, payload.org, payload.role),
      userId: payload.sub,
    };
  }

  private async authenticateApiKey(prefix: string, secret: string): Promise<Actor> {
    const [key] = await this.prisma.$queryRaw<
      Array<{ id: string; organization_id: string; secret_hash: string; revoked: boolean }>
    >`SELECT * FROM auth_api_key(${prefix})`;
    if (!key || key.revoked || !safeEqual(key.secret_hash, sha256Hex(secret))) {
      throw new UnauthorizedError('Invalid API key');
    }
    // Best effort; never blocks the request.
    void this.prisma
      .tenant(key.organization_id)
      .apiKey.update({ where: { id: key.id }, data: { lastUsedAt: new Date() } })
      .catch(() => undefined);
    return {
      type: 'API_KEY',
      id: key.id,
      label: `api-key:${prefix}`,
      organizationId: key.organization_id,
      // API keys can create and finalize invoices but not manage members or keys.
      role: 'ACCOUNTANT',
    };
  }

  userActor(userId: string, name: string, organizationId: string, role: MemberRole): Actor {
    return { type: 'USER', id: userId, label: name, organizationId, role };
  }

  private async issueSession(
    user: { id: string; email: string; name: string; locale: string },
    organizationId?: string,
  ): Promise<Session> {
    const memberships = await this.memberships(user.id);
    const membership = organizationId
      ? memberships.find((entry) => entry.organizationId === organizationId)
      : memberships[0];
    if (!membership) {
      throw new ForbiddenError('You are not a member of this organization');
    }
    const payload: AccessTokenPayload = {
      sub: user.id,
      org: membership.organizationId,
      role: membership.role,
      name: user.name,
    };
    const accessToken = await this.jwt.signAsync(payload, {
      secret: this.env.JWT_ACCESS_SECRET,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    });
    const refreshToken = randomToken(48);
    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: sha256Hex(refreshToken),
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_DAYS * 24 * 3600 * 1000),
      },
    });
    return {
      accessToken,
      refreshToken,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      user: { id: user.id, email: user.email, name: user.name, locale: user.locale },
      organizationId: membership.organizationId,
      role: membership.role,
      memberships,
    };
  }
}
