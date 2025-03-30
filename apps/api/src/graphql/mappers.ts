import type {
  Invoice as CanonicalInvoice,
  Money as CanonicalMoney,
  ValidationIssue as Issue,
} from '@erechnung/einvoice';
import type { ValidationReport as ReportRow } from '@prisma/client';
import {
  BadInputError,
  DomainError,
  InvoiceNotEditableError,
  InvoiceValidationError,
  NumberingConflictError,
} from '../common/errors';
import { type Money, Severity, type ValidationIssue, type ValidationReport } from './common.types';
import type { Locale } from './context';
import type {
  InvoiceNotEditable,
  InvoiceTotals,
  InvoiceValidationFailed,
  NumberingConflict,
  VatBreakdown,
} from './types';

export const money = (amount: number | bigint | null | undefined, currency: string): Money => ({
  amount: typeof amount === 'bigint' ? Number(amount) : (amount ?? 0),
  currency,
});

export function localizeIssue(issue: Issue, locale: Locale): ValidationIssue {
  return {
    ruleId: issue.ruleId,
    severity: issue.severity as Severity,
    field: issue.field ?? null,
    message: issue.message[locale],
    hint: issue.hint?.[locale] ?? null,
    technicalMessage: issue.technicalMessage,
  };
}

export function reportOf(row: ReportRow | null, locale: Locale): ValidationReport | null {
  if (!row) return null;
  const errors = (row.errors as unknown as Issue[]) ?? [];
  const warnings = (row.warnings as unknown as Issue[]) ?? [];
  return {
    valid: row.valid,
    scenario: row.scenario,
    errors: errors.map((issue) => localizeIssue(issue, locale)),
    warnings: warnings.map((issue) => localizeIssue(issue, locale)),
    validatorVersion: row.validatorVersion,
  };
}

export function totalsOf(invoice: CanonicalInvoice): InvoiceTotals {
  const { totals, currency } = invoice;
  const zero: CanonicalMoney = { amount: 0, currency };
  return {
    lineNetTotal: totals.lineNetTotal,
    allowanceTotal: totals.allowanceTotal ?? zero,
    chargeTotal: totals.chargeTotal ?? zero,
    totalWithoutVat: totals.totalWithoutVat,
    vatTotal: totals.vatTotal ?? zero,
    totalWithVat: totals.totalWithVat,
    paidAmount: totals.paidAmount ?? zero,
    amountDue: totals.amountDue,
  };
}

export function vatBreakdownOf(invoice: CanonicalInvoice): VatBreakdown[] {
  return invoice.vatBreakdown.map((entry) => ({
    category: entry.category,
    rate: entry.rate ?? null,
    taxableAmount: entry.taxableAmount,
    taxAmount: entry.taxAmount,
    exemptionReason: entry.exemptionReason ?? null,
  }));
}

type BusinessError = InvoiceValidationFailed | NumberingConflict | InvoiceNotEditable;

/** Turns the expected business errors into typed GraphQL results; everything else is rethrown. */
export function toBusinessError(error: unknown, locale: Locale): BusinessError {
  if (error instanceof InvoiceValidationError) {
    return {
      message:
        locale === 'de'
          ? 'Die Rechnung ist noch nicht vollständig.'
          : 'The invoice is not complete yet.',
      issues: error.issues.map((issue) => localizeIssue(issue, locale)),
    };
  }
  if (error instanceof BadInputError) {
    return {
      message: locale === 'de' ? 'Bitte prüfen Sie die Eingaben.' : 'Please check the input.',
      issues: error.fieldErrors.map((fieldError) => ({
        ruleId: 'INPUT',
        severity: Severity.ERROR,
        field: fieldError.path,
        message: fieldError.message,
        hint: null,
        technicalMessage: fieldError.message,
      })),
    };
  }
  if (error instanceof NumberingConflictError) {
    return { message: error.message, number: String(error.details?.number ?? '') };
  }
  if (error instanceof InvoiceNotEditableError) {
    return {
      message: error.message,
      status: error.details?.status as InvoiceNotEditable['status'],
    };
  }
  if (error instanceof DomainError) throw error;
  throw error;
}
