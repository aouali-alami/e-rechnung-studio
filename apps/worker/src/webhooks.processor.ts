import {
  decrypt,
  type DeliverWebhookJob,
  type DomainEventPayload,
  ENV,
  type Env,
  PrismaService,
  QueueService,
  signWebhook,
} from '@erechnung/core';
import { Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

const TIMEOUT_MS = 10_000;

/**
 * Webhook dispatch and delivery. Each delivery is signed with HMAC-SHA256
 * (`X-Signature: t=<unix>,v1=<hex>` over "<t>.<body>"), retried with exponential
 * backoff by BullMQ, and every attempt is recorded for the delivery log in the UI.
 */
@Injectable()
export class WebhooksProcessor {
  constructor(
    private readonly prisma: PrismaService,
    private readonly queues: QueueService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async handle(job: DeliverWebhookJob, attemptsMade: number, maxAttempts: number): Promise<void> {
    if (job.kind === 'dispatch') {
      await this.dispatch(job.event);
    } else {
      await this.deliver(job.organizationId, job.deliveryId, attemptsMade + 1 >= maxAttempts);
    }
  }

  private async dispatch(event: DomainEventPayload): Promise<void> {
    const db = this.prisma.tenant(event.organizationId);
    const webhooks = await db.webhook.findMany({
      where: { active: true, events: { has: event.type } },
    });
    for (const webhook of webhooks) {
      const delivery = await db.webhookDelivery.upsert({
        where: { webhookId_eventId: { webhookId: webhook.id, eventId: event.id } },
        create: {
          organizationId: event.organizationId,
          webhookId: webhook.id,
          eventId: event.id,
          eventType: event.type,
          payload: {
            id: event.id,
            type: event.type,
            createdAt: event.occurredAt,
            organizationId: event.organizationId,
            data: event.data,
          } as Prisma.InputJsonObject,
        },
        update: {},
      });
      await this.queues.deliverWebhook(event.organizationId, delivery.id);
    }
  }

  private async deliver(
    organizationId: string,
    deliveryId: string,
    lastAttempt: boolean,
  ): Promise<void> {
    const db = this.prisma.tenant(organizationId);
    const delivery = await db.webhookDelivery.findUnique({
      where: { id: deliveryId },
      include: { webhook: true },
    });
    if (!delivery || delivery.status === 'DELIVERED') return;

    const body = JSON.stringify(delivery.payload);
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = signWebhook(
      decrypt(delivery.webhook.secretEncrypted, this.env.ENCRYPTION_KEY),
      body,
      timestamp,
    );
    let status: number | null = null;
    let responseBody: string | null = null;
    let error: string | null = null;
    try {
      const response = await fetch(delivery.webhook.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'eRechnung-Studio-Webhooks/1.0',
          'X-Event-Id': delivery.eventId,
          'X-Event-Type': delivery.eventType,
          'X-Signature': signature,
        },
        body,
        redirect: 'manual',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      status = response.status;
      responseBody = (await response.text()).slice(0, 2000);
      if (!response.ok) error = `HTTP ${response.status}`;
    } catch (cause) {
      error = (cause as Error).message;
    }

    const delivered = error === null;
    await db.webhookDelivery.update({
      where: { id: deliveryId },
      data: {
        attempts: { increment: 1 },
        responseStatus: status,
        responseBody,
        error,
        status: delivered ? 'DELIVERED' : lastAttempt ? 'FAILED' : 'RETRYING',
        ...(delivered && { deliveredAt: new Date() }),
      },
    });
    if (!delivered) {
      throw new Error(`Webhook delivery failed: ${error}`);
    }
  }
}
