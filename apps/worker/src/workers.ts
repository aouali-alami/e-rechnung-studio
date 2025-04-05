import {
  type DeliverWebhookJob,
  type GenerateDocumentJob,
  type ParseReceivedJob,
  QUEUES,
  QueueService,
  type ValidateDocumentJob,
} from '@erechnung/core';
import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { type Job, UnrecoverableError, Worker } from 'bullmq';
import { DocumentsProcessor, PermanentError } from './documents.processor';
import { ReceivedProcessor } from './received.processor';
import { WebhooksProcessor } from './webhooks.processor';

/** Starts one BullMQ worker per queue and routes final failures to readable FAILED states. */
@Injectable()
export class Workers implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('Workers');
  private readonly workers: Worker[] = [];

  constructor(
    private readonly queues: QueueService,
    private readonly documents: DocumentsProcessor,
    private readonly received: ReceivedProcessor,
    private readonly webhooks: WebhooksProcessor,
  ) {}

  onApplicationBootstrap(): void {
    const connection = this.queues.connection;
    const permanent = <T>(task: () => Promise<T>) =>
      task().catch((error: unknown) => {
        throw error instanceof PermanentError ? new UnrecoverableError(error.message) : error;
      });

    this.start(
      QUEUES.generateDocument,
      (job: Job<GenerateDocumentJob>) => permanent(() => this.documents.generate(job.data)),
      (job: Job<GenerateDocumentJob>, reason) =>
        this.documents.markFailedByInvoice(
          job.data.organizationId,
          job.data.invoiceId,
          job.data.format,
          reason,
        ),
      { concurrency: 2 },
    );
    this.start(
      QUEUES.validateDocument,
      (job: Job<ValidateDocumentJob>) => permanent(() => this.documents.validate(job.data)),
      (job: Job<ValidateDocumentJob>, reason) =>
        this.documents.markFailed(job.data.organizationId, job.data.documentId, reason),
      { concurrency: 4 },
    );
    this.start(
      QUEUES.parseReceived,
      (job: Job<ParseReceivedJob>) => permanent(() => this.received.parse(job.data)),
      async (job: Job<ParseReceivedJob>, reason) => {
        this.logger.error(`parsing ${job.data.receivedInvoiceId} failed for good: ${reason}`);
      },
      { concurrency: 2 },
    );
    this.start(
      QUEUES.deliverWebhook,
      (job: Job<DeliverWebhookJob>) =>
        this.webhooks.handle(job.data, job.attemptsMade, job.opts.attempts ?? 1),
      async () => undefined,
      { concurrency: 8 },
    );
    void connection;
  }

  private start<T>(
    name: string,
    processor: (job: Job<T>) => Promise<unknown>,
    onFinalFailure: (job: Job<T>, reason: string) => Promise<void>,
    options: { concurrency: number },
  ): void {
    const worker = new Worker<T>(name, processor, {
      connection: this.queues.connection,
      concurrency: options.concurrency,
    });
    worker.on('failed', (job, error) => {
      if (!job) return;
      const final =
        error instanceof UnrecoverableError || job.attemptsMade >= (job.opts.attempts ?? 1);
      this.logger.warn(
        `${name} job ${job.id} failed (attempt ${job.attemptsMade}): ${error.message}`,
      );
      if (final) {
        void onFinalFailure(job, readable(error)).catch((cause: unknown) =>
          this.logger.error(`could not record failure: ${(cause as Error).message}`),
        );
      }
    });
    worker.on('error', (error) => this.logger.error(`${name} worker error: ${error.message}`));
    this.workers.push(worker);
    this.logger.log(`processing ${name} (concurrency ${options.concurrency})`);
  }

  async onApplicationShutdown(): Promise<void> {
    await Promise.all(this.workers.map((worker) => worker.close()));
  }
}

/** A short reason for the UI; details stay in the logs. */
function readable(error: Error): string {
  const message = error.message;
  if (/not reachable|ECONNREFUSED|fetch failed/i.test(message)) {
    return 'A required service (validator or PDF service) was not reachable. Use "Regenerate" to try again.';
  }
  return message.slice(0, 300);
}
