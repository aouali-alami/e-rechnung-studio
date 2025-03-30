import {
  type Actor,
  AuditService,
  decrypt,
  encrypt,
  ENV,
  type Env,
  PrismaService,
  randomToken,
  sha256Hex,
} from '@erechnung/core';
import { apiKeySchema, webhookSchema } from '@erechnung/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { ApiKey, Webhook } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { BadInputError, ForbiddenError, NotFoundError } from '../common/errors';
import { parseInput } from '../common/zod';

const assertOwnerUser = (actor: Actor) => {
  if (actor.type !== 'USER' || actor.role !== 'OWNER') {
    throw new ForbiddenError('Only owners can manage API keys and webhooks');
  }
};

/** Private and loopback hosts are refused in production to prevent SSRF through webhooks. */
export function isForbiddenWebhookHost(url: string): boolean {
  const host = new URL(url).hostname.toLowerCase();
  return (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.internal') ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    /^169\.254\./.test(host) ||
    host === '0.0.0.0' ||
    host === '[::1]' ||
    host.startsWith('[fc') ||
    host.startsWith('[fd')
  );
}

@Injectable()
export class ApiKeysService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(actor: Actor): Promise<ApiKey[]> {
    return this.prisma
      .tenant(actor.organizationId)
      .apiKey.findMany({ orderBy: { createdAt: 'desc' } });
  }

  /** The full key is returned only here, once; the database keeps its SHA-256. */
  async create(actor: Actor, raw: unknown): Promise<{ apiKey: ApiKey; secret: string }> {
    assertOwnerUser(actor);
    const { name } = parseInput(apiKeySchema, raw);
    const prefix = randomBytes(8).toString('hex').slice(0, 10);
    const secret = randomToken(32);
    const apiKey = await this.prisma.inTenant(actor.organizationId, async (tx) => {
      const created = await tx.apiKey.create({
        data: {
          organizationId: actor.organizationId,
          name,
          prefix,
          secretHash: sha256Hex(secret),
          createdById: actor.id,
        },
      });
      await this.audit.record(actor, 'api_key_create', 'api_key', created.id, { name, prefix }, tx);
      return created;
    });
    return { apiKey, secret: `ers_live_${prefix}_${secret}` };
  }

  async revoke(actor: Actor, id: string): Promise<ApiKey> {
    assertOwnerUser(actor);
    return this.prisma.inTenant(actor.organizationId, async (tx) => {
      const key = await tx.apiKey.findUnique({ where: { id } });
      if (!key) throw new NotFoundError('API key', id);
      const revoked = await tx.apiKey.update({
        where: { id },
        data: { revokedAt: key.revokedAt ?? new Date() },
      });
      await this.audit.record(actor, 'api_key_revoke', 'api_key', id, { prefix: key.prefix }, tx);
      return revoked;
    });
  }
}

@Injectable()
export class WebhooksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async list(actor: Actor): Promise<Webhook[]> {
    return this.prisma
      .tenant(actor.organizationId)
      .webhook.findMany({ orderBy: { createdAt: 'desc' } });
  }

  /** Creates a webhook; the signing secret is returned once and stored encrypted. */
  async create(actor: Actor, raw: unknown): Promise<{ webhook: Webhook; secret: string }> {
    assertOwnerUser(actor);
    const input = parseInput(webhookSchema, raw);
    if (this.env.NODE_ENV === 'production' && isForbiddenWebhookHost(input.url)) {
      throw new BadInputError('Webhooks to private or local addresses are not allowed', [
        { path: 'url', message: 'Use a public address' },
      ]);
    }
    const secret = `whsec_${randomToken(24)}`;
    const webhook = await this.prisma.inTenant(actor.organizationId, async (tx) => {
      const created = await tx.webhook.create({
        data: {
          organizationId: actor.organizationId,
          url: input.url,
          events: input.events,
          secretEncrypted: encrypt(secret, this.env.ENCRYPTION_KEY),
        },
      });
      await this.audit.record(
        actor,
        'webhook_create',
        'webhook',
        created.id,
        { url: input.url, events: input.events },
        tx,
      );
      return created;
    });
    return { webhook, secret };
  }

  async delete(actor: Actor, id: string): Promise<void> {
    assertOwnerUser(actor);
    await this.prisma.inTenant(actor.organizationId, async (tx) => {
      const webhook = await tx.webhook.findUnique({ where: { id } });
      if (!webhook) throw new NotFoundError('Webhook', id);
      await tx.webhook.delete({ where: { id } });
      await this.audit.record(actor, 'webhook_delete', 'webhook', id, { url: webhook.url }, tx);
    });
  }

  async deliveries(actor: Actor, webhookId: string, first = 25) {
    return this.prisma.tenant(actor.organizationId).webhookDelivery.findMany({
      where: { webhookId },
      orderBy: { createdAt: 'desc' },
      take: Math.min(first, 100),
    });
  }

  /** Secret for signing; used by the worker. */
  secretOf(webhook: Webhook): string {
    return decrypt(webhook.secretEncrypted, this.env.ENCRYPTION_KEY);
  }
}
