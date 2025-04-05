import 'reflect-metadata';
import { CoreModule } from '@erechnung/core';
import { Logger, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentsProcessor } from './documents.processor';
import { OutboxRelay } from './outbox.relay';
import { ReceivedProcessor } from './received.processor';
import { WebhooksProcessor } from './webhooks.processor';
import { Workers } from './workers';

@Module({
  imports: [CoreModule],
  providers: [OutboxRelay, DocumentsProcessor, ReceivedProcessor, WebhooksProcessor, Workers],
})
export class WorkerModule {}

async function bootstrap(): Promise<void> {
  const app = await NestFactory.createApplicationContext(WorkerModule);
  app.enableShutdownHooks();
  Logger.log('worker started', 'Bootstrap');
}

if (require.main === module) {
  void bootstrap();
}
