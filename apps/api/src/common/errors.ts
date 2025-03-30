import type { ValidationIssue } from '@erechnung/einvoice';

/**
 * Domain errors thrown by services. The REST layer turns them into RFC 9457
 * problem details, the GraphQL layer into typed results or coded errors.
 */
export class DomainError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'DomainError';
  }
}

export class NotFoundError extends DomainError {
  constructor(entity: string, id?: string) {
    super('NOT_FOUND', 404, `${entity} not found`, id ? { id } : undefined);
  }
}

export class ForbiddenError extends DomainError {
  constructor(message = 'You do not have permission for this action') {
    super('FORBIDDEN', 403, message);
  }
}

export class UnauthorizedError extends DomainError {
  constructor(message = 'Authentication required') {
    super('UNAUTHENTICATED', 401, message);
  }
}

export class ConflictError extends DomainError {
  constructor(code: string, message: string, details?: Record<string, unknown>) {
    super(code, 409, message, details);
  }
}

export class BadInputError extends DomainError {
  constructor(
    message: string,
    readonly fieldErrors: Array<{ path: string; message: string }> = [],
  ) {
    super('BAD_USER_INPUT', 400, message, { errors: fieldErrors });
  }
}

/** Business validation before finalize failed; nothing was changed. */
export class InvoiceValidationError extends DomainError {
  constructor(readonly issues: ValidationIssue[]) {
    super('INVOICE_VALIDATION_FAILED', 422, 'The invoice is not complete', {
      issues: issues.map((issue) => ({
        ruleId: issue.ruleId,
        field: issue.field,
        message: issue.message.en,
      })),
    });
  }
}

export class InvoiceNotEditableError extends ConflictError {
  constructor(status: string) {
    super('INVOICE_NOT_EDITABLE', `The invoice is ${status.toLowerCase()} and cannot be changed`, {
      status,
    });
  }
}

export class NumberingConflictError extends ConflictError {
  constructor(number: string) {
    super(
      'NUMBERING_CONFLICT',
      `The invoice number ${number} already exists. Check the number format in the settings.`,
      { number },
    );
  }
}

export class RateLimitedError extends DomainError {
  constructor(readonly retryAfterSeconds: number) {
    super('RATE_LIMITED', 429, 'Too many requests');
  }
}
