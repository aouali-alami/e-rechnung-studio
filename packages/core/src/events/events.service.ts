import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Redis } from 'ioredis';
import { ENV, type Env } from '../config/env';
import { QueueService } from '../queue/queue.service';
import type { DomainEventPayload, DomainEventType } from '../queue/queues';

/** Redis channel that GraphQL subscriptions listen on (all API instances). */
export const EVENTS_CHANNEL = 'erechnung.events';

/**
 * Publishes domain events. Each event goes to Redis Pub/Sub for live GraphQL
 * subscriptions and to the webhook queue. The webhook job id is the event id,
 * so an event is dispatched once even if it is published more than once.
 */
@Injectable()
export class EventsService implements OnModuleDestroy {
  private readonly publisher: Redis;

  constructor(
    @Inject(ENV) env: Env,
    private readonly queues: QueueService,
  ) {
    this.publisher = new Redis(env.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 3 });
  }

  async emit(
    type: DomainEventType,
    organizationId: string,
    data: Record<string, unknown>,
    id: string = randomUUID(),
  ): Promise<DomainEventPayload> {
    const event: DomainEventPayload = {
      id,
      type,
      organizationId,
      occurredAt: new Date().toISOString(),
      data,
    };
    await this.publisher.publish(EVENTS_CHANNEL, JSON.stringify(event));
    await this.queues.dispatchWebhooks(event);
    return event;
  }

  /** Live progress for GraphQL subscriptions only, without webhooks. */
  async publishOnly(
    type: DomainEventType,
    organizationId: string,
    data: Record<string, unknown>,
  ): Promise<void> {
    const event: DomainEventPayload = {
      id: randomUUID(),
      type,
      organizationId,
      occurredAt: new Date().toISOString(),
      data,
    };
    await this.publisher.publish(EVENTS_CHANNEL, JSON.stringify(event));
  }

  async onModuleDestroy(): Promise<void> {
    this.publisher.disconnect();
  }
}
