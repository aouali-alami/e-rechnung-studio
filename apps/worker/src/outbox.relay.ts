import { OUTBOX_TYPES, PrismaService, QueueService } from '@erechnung/core';
import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import type { DocumentFormat } from '@prisma/client';

const POLL_MS = 500;

interface PendingEvent {
  id: string;
  organization_id: string;
  type: string;
  payload: Record<string, unknown>;
}

/**
 * Transactional outbox relay: events written in the same transaction as a change
 * (finalize, upload) are turned into BullMQ jobs. Job ids are deterministic, so an
 * event relayed twice (e.g. after a crash) does not create a second job.
 */
@Injectable()
export class OutboxRelay implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(OutboxRelay.name);
  private timer: NodeJS.Timeout | undefined;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly queues: QueueService,
  ) {}

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => void this.tick(), POLL_MS);
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** Relays pending events; returns how many were handled. */
  async tick(): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    try {
      const events = await this.prisma.$queryRaw<PendingEvent[]>`SELECT * FROM outbox_pending(100)`;
      for (const event of events) {
        await this.relay(event);
        await this.prisma
          .tenant(event.organization_id)
          .outboxEvent.update({ where: { id: event.id }, data: { processedAt: new Date() } });
      }
      return events.length;
    } catch (error) {
      this.logger.error(`outbox relay failed: ${(error as Error).message}`);
      return 0;
    } finally {
      this.running = false;
    }
  }

  private async relay(event: PendingEvent): Promise<void> {
    const organizationId = event.organization_id;
    if (event.type === OUTBOX_TYPES.generateDocuments) {
      const { invoiceId, formats, generation } = event.payload as {
        invoiceId: string;
        formats: DocumentFormat[];
        generation: number;
      };
      for (const format of formats) {
        await this.queues.generateDocument({ organizationId, invoiceId, format }, generation);
      }
    } else if (event.type === OUTBOX_TYPES.parseReceived) {
      const { receivedInvoiceId } = event.payload as { receivedInvoiceId: string };
      await this.queues.parseReceived({ organizationId, receivedInvoiceId });
    } else {
      this.logger.warn(`unknown outbox event type ${event.type}`);
    }
  }
}
