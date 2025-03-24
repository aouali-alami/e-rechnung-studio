/**
 * Display formatting without floating point: amounts are formatted from integer cents
 * and decimal strings by string operations, so a displayed amount never differs from
 * the stored one.
 */
export type Locale = 'de' | 'en';

const SEPARATORS: Record<Locale, { group: string; decimal: string }> = {
  de: { group: '.', decimal: ',' },
  en: { group: ',', decimal: '.' },
};

const CURRENCY_SYMBOLS: Record<string, string> = { EUR: '€', USD: '$', GBP: '£', CHF: 'CHF' };

function group(digits: string, separator: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, separator);
}

/** 123456 cents, EUR -> "1.234,56 €" (de) or "€1,234.56" (en). */
export function formatCents(cents: number, currency: string, locale: Locale = 'de'): string {
  const negative = cents < 0;
  const digits = String(Math.abs(cents)).padStart(3, '0');
  const { group: g, decimal } = SEPARATORS[locale];
  const amount = `${group(digits.slice(0, -2), g)}${decimal}${digits.slice(-2)}`;
  const symbol = CURRENCY_SYMBOLS[currency] ?? currency;
  const sign = negative ? '-' : '';
  return locale === 'de' ? `${sign}${amount} ${symbol}` : `${sign}${symbol}${amount}`;
}

/** "1234.5" -> "1.234,5" (de); keeps every given decimal. */
export function formatDecimal(value: string, locale: Locale = 'de'): string {
  const negative = value.startsWith('-');
  const [integer = '0', fraction] = value.replace(/^[-+]/, '').split('.');
  const { group: g, decimal } = SEPARATORS[locale];
  return `${negative ? '-' : ''}${group(integer, g)}${fraction ? `${decimal}${fraction}` : ''}`;
}

/** "2025-04-01" -> "01.10.2026" (de) or "01/10/2026" (en-GB). */
export function formatDate(iso: string | undefined, locale: Locale = 'de'): string {
  if (!iso) return '';
  const [year, month, day] = iso.split('-');
  return locale === 'de' ? `${day}.${month}.${year}` : `${day}/${month}/${year}`;
}
