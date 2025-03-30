import {
  KositClient,
  PrismaService,
  QueueService,
  VeraPdfClient,
  ZugferdClient,
} from '@erechnung/core';
import { Controller, Get } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Public } from '../auth/decorators';

@ApiExcludeController()
@Public()
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly queues: QueueService,
    private readonly kosit: KositClient,
  ) {}

  @Get()
  async health() {
    const [database, redis, validator] = await Promise.all([
      this.prisma.$queryRaw`SELECT 1`.then(() => true).catch(() => false),
      this.queues.connection
        .ping()
        .then(() => true)
        .catch(() => false),
      this.kosit.health(),
    ]);
    return { status: database && redis ? 'ok' : 'degraded', database, redis, validator };
  }
}

export { VeraPdfClient, ZugferdClient };
