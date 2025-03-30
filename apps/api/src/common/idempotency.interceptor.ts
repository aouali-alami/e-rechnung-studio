import { PrismaService, sha256Hex } from '@erechnung/core';
import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { Response } from 'express';
import { from, type Observable, of, switchMap, tap } from 'rxjs';
import type { AuthenticatedRequest } from '../auth/decorators';
import { ConflictError } from './errors';

const KEY_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;

/**
 * `Idempotency-Key` for POST requests: the first response is stored per organization;
 * a retry with the same key and body gets the stored response, the same key with a
 * different body is rejected (422).
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(private readonly prisma: PrismaService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const response = context.switchToHttp().getResponse<Response>();
    const key = request.headers['idempotency-key'];
    if (request.method !== 'POST' || typeof key !== 'string' || !request.actor) {
      return next.handle();
    }
    if (!KEY_PATTERN.test(key)) {
      throw new ConflictError(
        'INVALID_IDEMPOTENCY_KEY',
        'Idempotency-Key must be 8–128 characters [A-Za-z0-9._:-]',
      );
    }
    const organizationId = request.actor.organizationId;
    const fileHash = (request as AuthenticatedRequest & { file?: { buffer: Buffer } }).file?.buffer;
    const requestHash = sha256Hex(
      JSON.stringify({
        path: request.path,
        body: request.body ?? null,
        file: fileHash ? sha256Hex(fileHash) : null,
      }),
    );
    const db = this.prisma.tenant(organizationId);

    return from(
      db.idempotencyKey.findUnique({ where: { organizationId_key: { organizationId, key } } }),
    ).pipe(
      switchMap((stored) => {
        if (stored) {
          if (stored.requestHash !== requestHash || stored.path !== request.path) {
            const error = new ConflictError(
              'IDEMPOTENCY_KEY_REUSED',
              'This Idempotency-Key was used for a different request',
            );
            Object.assign(error, { status: 422 });
            throw error;
          }
          response.status(stored.responseStatus).setHeader('Idempotent-Replayed', 'true');
          return of(stored.responseBody);
        }
        return next.handle().pipe(
          tap((body: unknown) => {
            void db.idempotencyKey
              .create({
                data: {
                  organizationId,
                  key,
                  method: request.method,
                  path: request.path,
                  requestHash,
                  responseStatus: response.statusCode,
                  responseBody: (body ?? null) as Prisma.InputJsonValue,
                },
              })
              .catch(() => undefined);
          }),
        );
      }),
    );
  }
}
