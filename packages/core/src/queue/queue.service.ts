import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { ENV, type Env } from '../config/env';
import {
  DEFAULT_JOB_OPTIONS,
  type DeliverWebhookJob,
  type DomainEventPayload,
  type GenerateDocumentJob,
  type ParseReceivedJob,
  QUEUES,
  type QueueName,
  type ValidateDocumentJob,
} from './queues';

/**
 * Producers for all BullMQ queues. Job ids are deterministic, so enqueueing the same
 * work twice (e.g. when the outbox relay retries) does not create a second job.
 */
@Injectable()
export class QueueService implements OnModuleDestroy {
  readonly connection: Redis;
  private readonly queues = new Map<QueueName, Queue>();

  constructor(@Inject(ENV) env: Env) {
    this.connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null, lazyConnect: true });
  }

  queue(name: QueueName): Queue {
    let queue = this.queues.get(name);
    if (!queue) {
      queue = new Queue(name, {
        connection: this.connection,
        defaultJobOptions: DEFAULT_JOB_OPTIONS,
      });
      this.queues.set(name, queue);
    }
    return queue;
  }

  all(): Queue[] {
    return Object.values(QUEUES).map((name) => this.queue(name));
  }

  async generateDocument(job: GenerateDocumentJob, generation = 1): Promise<void> {
    await this.queue(QUEUES.generateDocument).add('generate', job, {
      jobId: `${job.invoiceId}_${job.format}_${generation}`,
    });
  }

  async validateDocument(job: ValidateDocumentJob, attempt = 1): Promise<void> {
    await this.queue(QUEUES.validateDocument).add('validate', job, {
      jobId: `${job.documentId}_${attempt}`,
    });
  }

  async parseReceived(job: ParseReceivedJob): Promise<void> {
    await this.queue(QUEUES.parseReceived).add('parse', job, { jobId: job.receivedInvoiceId });
  }

  async dispatchWebhooks(event: DomainEventPayload): Promise<void> {
    const job: DeliverWebhookJob = {
      kind: 'dispatch',
      organizationId: event.organizationId,
      event,
    };
    await this.queue(QUEUES.deliverWebhook).add('dispatch', job, { jobId: `event_${event.id}` });
  }

  async deliverWebhook(organizationId: string, deliveryId: string): Promise<void> {
    const job: DeliverWebhookJob = { kind: 'deliver', organizationId, deliveryId };
    await this.queue(QUEUES.deliverWebhook).add('deliver', job, {
      jobId: `delivery_${deliveryId}`,
      attempts: 8,
      backoff: { type: 'exponential', delay: 10_000 },
    });
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all([...this.queues.values()].map((queue) => queue.close()));
    this.connection.disconnect();
  }
}
