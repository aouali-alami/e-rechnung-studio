import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { DomainError, RateLimitedError } from './errors';

/**
 * Every REST error is an RFC 9457 problem details document
 * (`application/problem+json`). GraphQL errors are handled by the GraphQL layer.
 */
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Errors');

  catch(exception: unknown, host: ArgumentsHost): void {
    if (host.getType<string>() !== 'http') {
      throw exception;
    }
    const response = host.switchToHttp().getResponse<Response>();
    const request = host.switchToHttp().getRequest<Request>();

    let status = 500;
    let code = 'INTERNAL_ERROR';
    let detail = 'An unexpected error occurred';
    let extra: Record<string, unknown> = {};

    if (exception instanceof DomainError) {
      status = exception.status;
      code = exception.code;
      detail = exception.message;
      extra = exception.details ?? {};
      if (exception instanceof RateLimitedError) {
        response.setHeader('Retry-After', String(exception.retryAfterSeconds));
      }
    } else if (exception instanceof ThrottlerException) {
      status = 429;
      code = 'RATE_LIMITED';
      detail = 'Too many requests';
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      code = status === 404 ? 'NOT_FOUND' : status === 413 ? 'PAYLOAD_TOO_LARGE' : 'HTTP_ERROR';
      const body = exception.getResponse();
      detail =
        typeof body === 'string'
          ? body
          : ((body as { message?: string }).message ?? exception.message);
    } else {
      this.logger.error(
        exception instanceof Error ? (exception.stack ?? exception.message) : String(exception),
      );
    }

    response
      .status(status)
      .type('application/problem+json')
      .json({
        // Extension members first, so they can never replace the RFC 9457 members.
        ...extra,
        type: `https://erechnung.dev/problems/${code.toLowerCase().replace(/_/g, '-')}`,
        title: code
          .toLowerCase()
          .replace(/_/g, ' ')
          .replace(/^\w/, (c) => c.toUpperCase()),
        status,
        detail,
        instance: request.originalUrl,
        code,
      });
  }
}
