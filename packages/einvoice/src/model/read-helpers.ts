import { type CurrencyCode, type Money, parseMoney, zeroMoney } from '../money/money';
import type { XmlNode } from '../xml/read';
import type { Identifier, VatCategoryCode } from './invoice';

/** Thrown when a document cannot be mapped to the canonical model. */
export class InvoiceReadError extends Error {
  constructor(
    message: string,
    /** Element the problem was found in, for error reporting. */
    readonly element?: string,
  ) {
    super(message);
    this.name = 'InvoiceReadError';
  }
}

/** Returns the group, or `undefined` when none of its fields carries a value. */
export function group<T extends object>(value: T): T | undefined {
  const hasValue = Object.values(value).some(
    (entry) => entry !== undefined && !(Array.isArray(entry) && entry.length === 0),
  );
  return hasValue ? value : undefined;
}

/** Removes `undefined` properties so parsed invoices are plain, comparable JSON data. */
export function plain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function identifierOf(
  node: XmlNode | undefined,
  schemeAttribute = 'schemeID',
): Identifier | undefined {
  const value = node?.text();
  if (value === undefined) {
    return undefined;
  }
  const schemeId = node?.attribute(schemeAttribute);
  return schemeId === undefined ? { value } : { value, schemeId };
}

export function moneyOf(
  node: XmlNode | undefined,
  defaultCurrency: CurrencyCode,
  element: string,
): Money | undefined {
  const text = node?.text();
  if (text === undefined) {
    return undefined;
  }
  try {
    return parseMoney(text, node?.attribute('currencyID') ?? defaultCurrency);
  } catch (error) {
    throw new InvoiceReadError(error instanceof Error ? error.message : 'Invalid amount', element);
  }
}

export function requiredMoney(
  node: XmlNode | undefined,
  defaultCurrency: CurrencyCode,
  element: string,
): Money {
  const value = moneyOf(node, defaultCurrency, element);
  if (value !== undefined) {
    return value;
  }
  try {
    return zeroMoney(defaultCurrency);
  } catch {
    throw new InvoiceReadError('The invoice currency is missing or invalid', element);
  }
}

/** The category code as written; unknown codes are kept so the validator can report them. */
export function vatCategoryOf(text: string | undefined): VatCategoryCode {
  return (text ?? '') as VatCategoryCode;
}

export function isTrue(text: string | undefined): boolean {
  return text === 'true' || text === '1';
}
