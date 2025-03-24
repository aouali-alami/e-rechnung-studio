import { Global, Module } from '@nestjs/common';
import { ArchiveService } from './archive/archive.service';
import { AuditService } from './audit/audit.service';
import { ENV, loadEnv } from './config/env';
import { PrismaService } from './database/prisma.service';
import { EventsService } from './events/events.service';
import { KositClient } from './kosit/kosit.client';
import { QueueService } from './queue/queue.service';
import { VeraPdfClient, ZugferdClient } from './pdf/sidecars';
import { StorageService } from './storage/storage.service';

/** Infrastructure shared by the API and the worker. */
@Global()
@Module({
  providers: [
    { provide: ENV, useFactory: () => loadEnv() },
    PrismaService,
    StorageService,
    QueueService,
    EventsService,
    ArchiveService,
    AuditService,
    KositClient,
    ZugferdClient,
    VeraPdfClient,
  ],
  exports: [
    ENV,
    PrismaService,
    StorageService,
    QueueService,
    EventsService,
    ArchiveService,
    AuditService,
    KositClient,
    ZugferdClient,
    VeraPdfClient,
  ],
})
export class CoreModule {}
