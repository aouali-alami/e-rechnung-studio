import { Decimal } from '../decimal/decimal';

/** ISO 4217 alphabetic currency code, e.g. "EUR". */
export type CurrencyCode = string;

/**
 * A monetary amount as an integer number of hundredths of the currency unit.
 *
 * EN 16931 limits every amount to two decimals (BR-DEC-*) regardless of the
 * currency, so "minor unit" always means 1/100 here.
 */
export interface Money {
  readonly amount: number;
  readonly currency: CurrencyCode;
}

export class MoneyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MoneyError';
  }
}

const CURRENCY_PATTERN = /^[A-Z]{3}$/;

/** Number of decimals of every EN 16931 amount. */
export const MONEY_SCALE = 2;

export function money(amount: number, currency: CurrencyCode): Money {
  if (!Number.isSafeInteger(amount)) {
    throw new MoneyError(`Money amount must be a safe integer of minor units, got ${amount}`);
  }
  if (!CURRENCY_PATTERN.test(currency)) {
    throw new MoneyError(`Invalid currency code: "${currency}"`);
  }
  // Avoid a negative zero leaking into serialised output.
  return { amount: amount === 0 ? 0 : amount, currency };
}

export function zeroMoney(currency: CurrencyCode): Money {
  return money(0, currency);
}

function assertSameCurrency(a: Money, b: Money): void {
  if (a.currency !== b.currency) {
    throw new MoneyError(`Currency mismatch: ${a.currency} vs ${b.currency}`);
  }
}

export function addMoney(a: Money, b: Money): Money {
  assertSameCurrency(a, b);
  return money(a.amount + b.amount, a.currency);
}

export function subtractMoney(a: Money, b: Money): Money {
  assertSameCurrency(a, b);
  return money(a.amount - b.amount, a.currency);
}

export function negateMoney(a: Money): Money {
  return money(-a.amount, a.currency);
}

export function sumMoney(amounts: readonly Money[], currency: CurrencyCode): Money {
  return amounts.reduce(addMoney, zeroMoney(currency));
}

export function moneyEquals(a: Money, b: Money): boolean {
  return a.currency === b.currency && a.amount === b.amount;
}

/** Rounds a decimal value in currency units to minor units (half away from zero). */
export function moneyFromDecimal(value: Decimal, currency: CurrencyCode): Money {
  const minorUnits = value.toScaled(MONEY_SCALE);
  if (
    minorUnits > BigInt(Number.MAX_SAFE_INTEGER) ||
    minorUnits < BigInt(Number.MIN_SAFE_INTEGER)
  ) {
    throw new MoneyError(`Amount out of range: ${value.toString()}`);
  }
  return money(Number(minorUnits), currency);
}

export function moneyToDecimal(value: Money): Decimal {
  return Decimal.fromScaled(BigInt(value.amount), MONEY_SCALE);
}

/**
 * Parses an amount as written in an invoice document ("1234.50").
 * More than two decimals are rejected rather than rounded: silently changing
 * an amount somebody else issued would falsify the document.
 */
export function parseMoney(text: string, currency: CurrencyCode): Money {
  const value = Decimal.parse(text).normalize();
  if (value.scale > MONEY_SCALE) {
    throw new MoneyError(`Amount has more than ${MONEY_SCALE} decimals: "${text}"`);
  }
  return moneyFromDecimal(value, currency);
}

/** Formats for XML output: plain decimal with exactly two decimals, e.g. "1234.50". */
export function formatMoney(value: Money): string {
  return moneyToDecimal(value).toString();
}
