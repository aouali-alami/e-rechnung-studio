import {
  type DomainEventPayload,
  ENV,
  type Env,
  EVENTS_CHANNEL,
  PrismaService,
} from '@erechnung/core';
import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { Args, ID, Resolver, Subscription } from '@nestjs/graphql';
import { RedisPubSub } from 'graphql-redis-subscriptions';
import { Redis } from 'ioredis';
import type { GqlContext } from './context';
import { Document, ReceivedInvoice } from './types';

/**
 * Redis-backed PubSub, so subscriptions work across several API instances. Workers and
 * services publish domain events on one channel; each subscription filters by organization.
 */
@Injectable()
export class PubSubProvider implements OnModuleDestroy {
  readonly pubSub: RedisPubSub;

  constructor(@Inject(ENV) env: Env) {
    this.pubSub = new RedisPubSub({
      publisher: new Redis(env.REDIS_URL, { lazyConnect: true }),
      subscriber: new Redis(env.REDIS_URL, { lazyConnect: true }),
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.pubSub.close();
  }
}

type EventMessage = DomainEventPayload;
const organizationOf = (context: GqlContext) => context.req.actor?.organizationId;

@Resolver()
export class SubscriptionsResolver {
  constructor(
    private readonly pubSubProvider: PubSubProvider,
    private readonly prisma: PrismaService,
  ) {}

  @Subscription(() => Document, {
    description:
      'Live status of the documents of an invoice while they are generated and validated',
    filter: (event: EventMessage, variables: { invoiceId: string }, context: GqlContext) =>
      event.type === 'document.processed' &&
      event.organizationId === organizationOf(context) &&
      event.data.invoiceId === variables.invoiceId,
    resolve(this: SubscriptionsResolver, event: EventMessage) {
      return this.prisma
        .tenant(event.organizationId)
        .document.findUnique({ where: { id: String(event.data.documentId) } });
    },
  })
  documentProcessed(@Args('invoiceId', { type: () => ID }) _invoiceId: string) {
    return this.pubSubProvider.pubSub.asyncIterator(EVENTS_CHANNEL);
  }

  @Subscription(() => ReceivedInvoice, {
    description: 'A received invoice was processed for the current organization',
    filter: (event: EventMessage, _variables: unknown, context: GqlContext) =>
      event.type === 'invoice.received' && event.organizationId === organizationOf(context),
    async resolve(this: SubscriptionsResolver, event: EventMessage) {
      const row = await this.prisma
        .tenant(event.organizationId)
        .receivedInvoice.findUnique({ where: { id: String(event.data.receivedInvoiceId) } });
      return row ? { ...row, createdAt: row.receivedAt } : null;
    },
  })
  invoiceReceived() {
    return this.pubSubProvider.pubSub.asyncIterator(EVENTS_CHANNEL);
  }
}
