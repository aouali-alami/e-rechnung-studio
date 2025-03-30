import 'reflect-metadata';
import { loadEnv, QueueService } from '@erechnung/core';
import { createBullBoard } from '@bull-board/api';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { ExpressAdapter } from '@bull-board/express';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import basicAuth from 'express-basic-auth';
import { AppModule } from './app.module';
import { ProblemDetailsFilter } from './common/problem.filter';

async function bootstrap(): Promise<void> {
  const env = loadEnv();
  const app = await NestFactory.create(AppModule, { bufferLogs: false });
  app.use(cookieParser());
  app.enableCors({ origin: env.WEB_URL, credentials: true });
  app.useGlobalFilters(new ProblemDetailsFilter());
  app.enableShutdownHooks();

  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('eRechnung Studio API')
      .setDescription(
        [
          'REST API for integrations (shops, ERPs, n8n). The web app uses GraphQL at /graphql.',
          '',
          'Authenticate with an organization API key: `Authorization: Bearer ers_live_…` (create one under Settings → API keys).',
          'Amounts are integer cents; quantities, prices and rates are decimal strings. Errors are RFC 9457 problem details.',
          'POST endpoints accept an `Idempotency-Key` header. Rate limit: 120 requests per minute per API key.',
        ].join('\n'),
      )
      .setVersion('1.0')
      .addBearerAuth({
        type: 'http',
        scheme: 'bearer',
        description: 'API key (ers_live_…) or user access token',
      })
      .build(),
  );
  SwaggerModule.setup('docs', app, document, { jsonDocumentUrl: 'docs/openapi.json' });

  // Queue dashboard: development only, behind basic auth.
  if (env.NODE_ENV !== 'production') {
    const serverAdapter = new ExpressAdapter();
    serverAdapter.setBasePath('/admin/queues');
    createBullBoard({
      queues: app
        .get(QueueService)
        .all()
        .map((queue) => new BullMQAdapter(queue)),
      serverAdapter,
    });
    app.use(
      '/admin/queues',
      basicAuth({
        users: { [env.QUEUE_DASHBOARD_USER]: env.QUEUE_DASHBOARD_PASSWORD },
        challenge: true,
      }),
      serverAdapter.getRouter(),
    );
  }

  await app.listen(env.API_PORT, '0.0.0.0');
  Logger.log(`API on ${env.PUBLIC_API_URL} · GraphQL /graphql · REST docs /docs`, 'Bootstrap');
}

void bootstrap();
